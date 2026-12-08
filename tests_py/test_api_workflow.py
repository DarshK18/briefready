"""End-to-end FastAPI workflow, security, tenant isolation, and outreach tests."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from backend.main import app


def test_judge_opens_workspace_without_login_and_runs_rules_fallback(isolated_env):
    with TestClient(app) as client:
        sess_res = client.get("/api/session")
        assert sess_res.status_code == 200
        data = sess_res.json()
        assert data["user"]["is_guest"] is True
        csrf = data["csrf"]
        assert "brsid=" in sess_res.headers.get("set-cookie", "")

        # One-word rejected
        bad = client.post(
            "/api/analyze",
            headers={"x-csrf-token": csrf},
            json={"text": "website", "channel": "WhatsApp", "consent": True},
        )
        assert bad.status_code == 400

        # No Gemini key -> Rules + MiniLM results returned with ai_status = not_analysed_yet
        res = client.post(
            "/api/analyze",
            headers={"x-csrf-token": csrf},
            json={
                "text": "Need a modern website jaldi. My budget is 2 lakh rupees. Kal tak batao.",
                "channel": "WhatsApp",
                "consent": True,
            },
        )
        assert res.status_code == 200
        body = res.json()
        analysis = body["analysis"]
        assert analysis["ai_status"] == "not_analysed_yet"
        assert analysis["sha256_hash"]
        assert any(i["status"] == "CONFIRMED" and "2 lakh" in (i["quote"] or "") for i in analysis["items"])
        assert any(i["status"] == "UNCLEAR" and i.get("vague_term") == "jaldi" for i in analysis["items"])


def test_full_e2e_mocked_gemini_whatsapp_review_outreach_export_delete(isolated_env):
    async def fake_gemini(**kwargs):
        contents_text = kwargs["contents"][0]["parts"][0]["text"]
        if "Profile the project" in contents_text:
            return {
                "profile": {"project_type": "service app", "domain": "home repair", "size": "small", "reasoning": "Single service workflow."},
                "items": [
                    {
                        "id": "c1",
                        "dimension": "Core Features & Functionality",
                        "status": "CONFIRMED",
                        "statement": "Technicians upload before/after work photos",
                        "quote": "Photo upload for before and after work.",
                        "kind": "feature",
                        "actor": "technician",
                        "reading": "the app lets technicians upload photos.",
                        "srs_section": "Functional",
                    }
                ],
            }
        return {
            "items": [
                {
                    "id": "m1",
                    "dimension": "Technical Constraints & Hosting",
                    "status": "MISSING",
                    "statement": "Photo storage and max file count not specified",
                    "unsettled_decision": "Photo storage and file limits",
                    "dev_note": "Impacts S3/cloud storage sizing and mobile bandwidth.",
                    "srs_section": "Non-functional",
                    "question": {"priority": "P1", "text": "How many photos per job and what storage retention do you need?"},
                }
            ],
            "completeness_note": "Core photo feature is clear; storage and timeline remain open.",
        }

    with TestClient(app) as client:
        # Configure key on server for test
        sess = client.get("/api/session").json()
        csrf = sess["csrf"]
        assert client.post("/api/setup/gemini", headers={"x-csrf-token": csrf}, json={"api_key": "fake-key", "model": "gemini-flash-latest"}).status_code == 200

        # Create explicit project and test rename/modify via PATCH
        proj_res = client.post(
            "/api/projects",
            headers={"x-csrf-token": csrf},
            json={"name": "Service App", "client_name": "Ravi", "channel": "WhatsApp", "date_received": "2026-12-05"},
        )
        assert proj_res.status_code == 201
        project_id = proj_res.json()["project"]["id"]

        patch_res = client.patch(
            f"/api/projects/{project_id}",
            headers={"x-csrf-token": csrf},
            json={"name": "Service Tracking App", "client_name": "Ravi Kumar"},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["project"]["name"] == "Service Tracking App"
        assert patch_res.json()["project"]["client_name"] == "Ravi Kumar"

        with patch("backend.analyzer.generate_json_with_retry", new=AsyncMock(side_effect=fake_gemini)):
            # WhatsApp chat import sends text="" and messages=[...] — must verify quotes against combined!
            analyze_res = client.post(
                "/api/analyze",
                headers={"x-csrf-token": csrf},
                json={
                    "text": "",
                    "channel": "WhatsApp",
                    "consent": True,
                    "project_id": project_id,
                    "messages": [
                        {"sender": "Ravi", "time": "17/03/25 10:30", "text": "Photo upload for before and after work."},
                        {"sender": "Priya", "time": "17/03/25 10:31", "text": "Payments by card and UPI."},
                    ],
                },
            )
        assert analyze_res.status_code == 200
        analysis = analyze_res.json()["analysis"]
        c1 = next(i for i in analysis["items"] if i["id"] == "c1")
        assert c1["quote_verified"] is True
        assert c1["source"] == {"sender": "Ravi", "time": "17/03/25 10:30"}

        # Human review override requires nonempty one-line reason
        empty_rev = client.post(
            f"/api/snapshots/{analysis['id']}/review",
            headers={"x-csrf-token": csrf},
            json={"item_id": "m1", "action": "override", "status": "UNCLEAR", "dev_note": "   ", "reason": ""},
        )
        assert empty_rev.status_code == 400

        missing_reason_rev = client.post(
            f"/api/snapshots/{analysis['id']}/review",
            headers={"x-csrf-token": csrf},
            json={"item_id": "m1", "action": "override", "status": "CONFIRMED", "reason": ""},
        )
        assert missing_reason_rev.status_code == 400

        rev = client.post(
            f"/api/snapshots/{analysis['id']}/review",
            headers={"x-csrf-token": csrf},
            json={"item_id": "m1", "action": "override", "status": "UNCLEAR", "reason": "Confirmed partially in call"},
        )
        assert rev.status_code == 200
        assert any(i["id"] == "m1" and i["status"] == "UNCLEAR" for i in rev.json()["analysis"]["items"])

        # Add contact & test exact-text SHA-256 gate + Slack send check
        contact_res = client.post(
            "/api/contacts",
            headers={"x-csrf-token": csrf},
            json={"name": "Ravi", "email": "ravi@example.com", "phone": "+91 98765 43210", "slack_target": "#client-ravi", "project_id": project_id},
        )
        assert contact_res.status_code == 201
        contact_id = contact_res.json()["contact"]["id"]

        msg_text = "Hi Ravi, how many photos per job?"
        app_res = client.post(
            "/api/outreach",
            headers={"x-csrf-token": csrf},
            json={"action": "approve", "analysis_id": analysis["id"], "contact_id": contact_id, "channel": "whatsapp", "text": msg_text},
        )
        assert app_res.status_code == 201
        approval_id = app_res.json()["approval"]["id"]

        # Tampered text blocked with 409
        tampered = client.post(
            "/api/outreach",
            headers={"x-csrf-token": csrf},
            json={"action": "send", "approval_id": approval_id, "text": msg_text + " extra"},
        )
        assert tampered.status_code == 409

        # Exact text passes
        sent = client.post(
            "/api/outreach",
            headers={"x-csrf-token": csrf},
            json={"action": "send", "approval_id": approval_id, "text": msg_text},
        )
        assert sent.status_code == 200
        assert "wa.me/919876543210" in sent.json()["link"]

        # Export project JSON
        exp = client.get(f"/api/projects/{project_id}/export")
        assert exp.status_code == 200
        exp_json = exp.json()
        assert exp_json["project"]["id"] == project_id
        assert len(exp_json["snapshots"]) == 1
        assert len(exp_json["review_logs"]) == 1
        assert len(exp_json["outreach_records"]) == 1

        # Tenant isolation: a second guest client cannot read or delete first project
        with TestClient(app) as other_client:
            other_sess = other_client.get("/api/session").json()
            assert other_client.get(f"/api/projects/{project_id}").status_code == 404
            assert other_client.delete(f"/api/projects/{project_id}", headers={"x-csrf-token": other_sess["csrf"]}).status_code == 404

        # Owner deletes project cleanly
        del_res = client.delete(f"/api/projects/{project_id}", headers={"x-csrf-token": csrf})
        assert del_res.status_code == 200
        assert client.get(f"/api/projects/{project_id}").status_code == 404


def test_csrf_and_login_rate_limit(isolated_env):
    with TestClient(app) as client:
        client.get("/api/session")
        # Missing CSRF header -> 403
        no_csrf = client.post("/api/projects", json={"name": "Test", "channel": "WhatsApp"})
        assert no_csrf.status_code == 403

        # 5 bad logins -> 401, 6th -> 429
        for _ in range(5):
            r = client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "wrong"})
            assert r.status_code == 401
        r6 = client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "wrong"})
        assert r6.status_code == 429


def test_auto_project_naming_and_modified_prompt_versioning(isolated_env):
    with TestClient(app) as client:
        sess = client.get("/api/session").json()
        csrf = sess["csrf"]

        # 1. Analyze prompt without explicit project_id/project_name -> auto-named project v1
        r1 = client.post(
            "/api/analyze",
            headers={"x-csrf-token": csrf},
            json={
                "text": "Western Agro Machinery B2B Dealer Portal for 250 dealers with Razorpay and credit limit.",
                "channel": "Email",
                "consent": True,
            },
        )
        assert r1.status_code == 200
        a1 = r1.json()["analysis"]
        assert a1["version"] == 1
        assert a1["project_name"] and a1["project_name"] != "Client request"

        # 2. Submit modified version of same prompt WITHOUT passing project_id -> attaches as v2 on SAME project
        r2 = client.post(
            "/api/analyze",
            headers={"x-csrf-token": csrf},
            json={
                "text": "Western Agro Machinery B2B Dealer Portal for 300 dealers with Razorpay, credit limit, and Go-live 30 April 2027.",
                "channel": "Email",
                "consent": True,
            },
        )
        assert r2.status_code == 200
        a2 = r2.json()["analysis"]
        assert a2["project_id"] == a1["project_id"]
        assert a2["version"] == 2

        # 3. Submit completely different prompt without project_id -> creates separate project v1
        r3 = client.post(
            "/api/analyze",
            headers={"x-csrf-token": csrf},
            json={
                "text": "Dental clinic website in Pune with appointment booking and clinic photos.",
                "channel": "WhatsApp",
                "consent": True,
            },
        )
        assert r3.status_code == 200
        a3 = r3.json()["analysis"]
        assert a3["project_id"] != a1["project_id"]
        assert a3["version"] == 1

        # 4. Hospital Patient Portal vs B2B Dealer Portal must create distinct auto-named projects
        r4 = client.post(
            "/api/analyze",
            headers={"x-csrf-token": csrf},
            json={
                "text": "Lotus Multispeciality Hospital Pune 220-bed patient web portal Android iOS appointments with 45 doctors PayU OTP.",
                "channel": "Email",
                "consent": True,
            },
        )
        assert r4.status_code == 200
        a4 = r4.json()["analysis"]
        assert a4["project_id"] not in (a1["project_id"], a3["project_id"])
        assert a4["version"] == 1


def test_outreach_ai_draft_from_requirements_and_delete(isolated_env, monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "")
    monkeypatch.setenv("SMTP_FROM", "")
    with TestClient(app) as client:
        sess = client.get("/api/session").json()
        csrf = sess["csrf"]

        analyze_res = client.post(
            "/api/analyze",
            headers={"x-csrf-token": csrf},
            json={
                "text": "Need 4 pages website: Home, Services, Doctors, Contact. Budget is INR 2 lakh. Launch quickly.",
                "channel": "Email",
                "consent": True,
            },
        )
        assert analyze_res.status_code == 200
        analysis = analyze_res.json()["analysis"]

        contact_res = client.post(
            "/api/contacts",
            headers={"x-csrf-token": csrf},
            json={"name": "Hydra", "email": "hydra@example.com", "phone": "+91 98765 00001", "project_id": analysis["project_id"]},
        )
        assert contact_res.status_code == 201
        contact_id = contact_res.json()["contact"]["id"]

        # Offline fallback draft produces full detailed breakdown for Email, WhatsApp, and Slack
        for ch in ("email", "whatsapp", "slack"):
            fallback_res = client.post(
                "/api/outreach/draft",
                headers={"x-csrf-token": csrf},
                json={"analysis_id": analysis["id"], "contact_id": contact_id, "channel": ch},
            )
            assert fallback_res.status_code == 200
            fb = fallback_res.json()
            assert fb["source"] == "requirements_template"
            if ch == "email":
                assert fb["draft"].startswith("Subject: ")
            assert "Hi Hydra," in fb["draft"]
            assert "Confirmed Requirements" in fb["draft"]
            assert "Points Needing Clarification" in fb["draft"]
            assert "Prioritized Questions" in fb["draft"]
            assert "2 lakh" in fb["draft"]
            assert "Next Steps:" in fb["draft"]

        # AI-backed requirements email with PII redaction + custom Subject in mailto link
        monkeypatch.setenv("GEMINI_API_KEY", "test-key")
        captured_prompts: list[str] = []

        async def fake_outreach_gemini(**kwargs):
            captured_prompts.append(kwargs["contents"][0]["parts"][0]["text"])
            return {
                "subject": "Scope Confirmation — Clinic Website",
                "body": "Hi Hydra,\n\nConfirmed: 4 pages (Home, Services, Doctors, Contact) and INR 2 lakh budget.\n\n1. What target launch date works for you?\n\nBest regards,",
            }

        with patch("backend.outreach_service.generate_json_with_retry", new=AsyncMock(side_effect=fake_outreach_gemini)):
            ai_res = client.post(
                "/api/outreach/draft",
                headers={"x-csrf-token": csrf},
                json={"analysis_id": analysis["id"], "contact_id": contact_id, "channel": "email"},
            )
        assert ai_res.status_code == 200
        ai_data = ai_res.json()
        assert ai_data["source"] == "ai"
        assert "Subject: Scope Confirmation" in ai_data["draft"]
        assert "INR 2 lakh" in ai_data["draft"]
        assert captured_prompts

        # Approve, user edits one line -> old approval blocked (409), re-approve -> send extracts Subject cleanly
        app1 = client.post(
            "/api/outreach",
            headers={"x-csrf-token": csrf},
            json={"action": "approve", "analysis_id": analysis["id"], "contact_id": contact_id, "channel": "email", "text": ai_data["draft"]},
        )
        assert app1.status_code == 201
        edited_text = ai_data["draft"] + "\nTeam BriefReady"
        blocked = client.post(
            "/api/outreach",
            headers={"x-csrf-token": csrf},
            json={"action": "send", "approval_id": app1.json()["approval"]["id"], "text": edited_text},
        )
        assert blocked.status_code == 409

        app2 = client.post(
            "/api/outreach",
            headers={"x-csrf-token": csrf},
            json={"action": "approve", "analysis_id": analysis["id"], "contact_id": contact_id, "channel": "email", "text": edited_text},
        )
        assert app2.status_code == 201
        approval_id = app2.json()["approval"]["id"]

        sent = client.post(
            "/api/outreach",
            headers={"x-csrf-token": csrf},
            json={"action": "send", "approval_id": approval_id, "text": edited_text},
        )
        assert sent.status_code == 200
        assert "subject=Scope%20Confirmation" in (sent.json()["link"] or "")

        # Other tenant cannot delete outreach record; owner can delete outreach record and contact cleanly
        with TestClient(app) as other_client:
            other_csrf = other_client.get("/api/session").json()["csrf"]
            other_del = other_client.request(
                "DELETE",
                "/api/outreach",
                headers={"x-csrf-token": other_csrf},
                json={"id": approval_id},
            )
            assert other_del.status_code == 404

        del_rec = client.request(
            "DELETE",
            "/api/outreach",
            headers={"x-csrf-token": csrf},
            json={"id": approval_id},
        )
        assert del_rec.status_code == 200
        remaining_ids = [r["id"] for r in client.get(f"/api/outreach?analysis_id={analysis['id']}").json()["records"]]
        assert approval_id not in remaining_ids

        del_contact = client.request(
            "DELETE",
            "/api/contacts",
            headers={"x-csrf-token": csrf},
            json={"id": contact_id},
        )
        assert del_contact.status_code == 200
        assert not any(c["id"] == contact_id for c in client.get("/api/contacts").json()["contacts"])


def test_rich_clause_extraction_manual_check_and_structured_draft_persistence(isolated_env):
    with TestClient(app) as client:
        sess = client.get("/api/session").json()
        csrf = sess["csrf"]

        bakery_prompt = (
            "We want an insurance policy management platform for our agents and customers, launched quickly. "
            "Out of scope: mobile app and loyalty program. "
            "No user login or customer accounts; Cash on delivery is not required. Payment by UPI and card. "
            "Bakery team provides product photos, designer creates banners. "
            "Budget: maximum INR 1,50,000. Hosted on AWS with 2 revisions."
        )
        res = client.post(
            "/api/analyze",
            headers={"x-csrf-token": csrf},
            json={"text": bakery_prompt, "channel": "WhatsApp", "consent": True},
        )
        assert res.status_code == 200
        analysis = res.json()["analysis"]
        items = analysis["items"]
        assert len(items) >= 9
        confirmed_quotes = " ".join(i.get("quote") or "" for i in items if i["status"] == "CONFIRMED")
        assert "Out of scope: mobile app and loyalty program." in confirmed_quotes
        assert "INR 1,50,000" in confirmed_quotes
        assert "UPI" in confirmed_quotes
        assert "AWS" in confirmed_quotes

        # Item status can transition cleanly to MANUAL_CHECK ('Needs manual check') and persist
        first_id = items[0]["id"]
        rev = client.post(
            f"/api/snapshots/{analysis['id']}/review",
            headers={"x-csrf-token": csrf},
            json={
                "item_id": first_id,
                "action": "override",
                "status": "MANUAL_CHECK",
                "reason": "Flagged for manual verification",
            },
        )
        assert rev.status_code == 200
        updated_item = next(i for i in rev.json()["analysis"]["items"] if i["id"] == first_id)
        assert updated_item["status"] == "MANUAL_CHECK"
        assert rev.json()["analysis"]["counts"]["manual_check"] == 1

        # Structured brief (10 fields) + 8-point checklist save & persist across reload
        put_draft = client.put(
            f"/api/snapshots/{analysis['id']}/draft",
            headers={"x-csrf-token": csrf},
            json={
                "draft": {
                    "title": analysis["title"],
                    "channel": analysis["channel"],
                    "sections": [],
                    "checklist": [],
                    "decisionChecklist": [{"key": "pages", "label": "Pages / Screens", "status": "MANUAL_CHECK"}],
                    "structuredBrief": {
                        "deliverable": "Insurance platform",
                        "pages": "To be confirmed",
                        "features": "UPI and card payments",
                        "content_assets": "Team provides product photos",
                        "responsibilities": "To be confirmed",
                        "deadline": "To be confirmed",
                        "budget": "INR 1,50,000",
                        "hosting": "AWS",
                        "definition_of_done": "2 revisions",
                        "additional_notes": "Verify UAT owner before kickoff.",
                    },
                }
            },
        )
        assert put_draft.status_code == 200
        fetched = client.get(f"/api/analyses?id={analysis['id']}").json()["analysis"]
        assert fetched["draft"]["decisionChecklist"][0]["status"] == "MANUAL_CHECK"
        assert fetched["draft"]["structuredBrief"]["additional_notes"] == "Verify UAT owner before kickoff."


def test_mistral_provider_support_and_use_ai_toggle(isolated_env, monkeypatch):
    monkeypatch.setenv("MISTRAL_API_KEY", "test-mistral-secret")

    from backend.config import ENV, resolve_ai_target

    target = resolve_ai_target()
    assert target["provider"] == "mistral"
    assert target["model"] == ENV.mistral_model

    captured_urls: list[str] = []

    class FakeResp:
        is_success = True
        status_code = 200

        def __init__(self, content_obj: dict):
            self._obj = content_obj

        def json(self):
            import json as _json

            return {"choices": [{"message": {"content": _json.dumps(self._obj)}}]}

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            captured_urls.append(url)
            prompt_blob = json["messages"][1]["content"]
            if "Profile the project" in prompt_blob:
                return FakeResp(
                    {
                        "profile": {"project_type": "online store", "domain": "bakery", "size": "medium"},
                        "items": [
                            {
                                "id": "m1",
                                "dimension": "Core Features & Functionality",
                                "status": "CONFIRMED",
                                "statement": "Payment by UPI only",
                                "quote": "Payment by UPI only.",
                            },
                            {
                                "id": "m_bad_num",
                                "dimension": "Budget & Timeline",
                                "status": "CONFIRMED",
                                "statement": "Budget limit INR 9,99,999",
                                "quote": "Budget: maximum INR 1,50,000.",
                            },
                        ],
                    }
                )
            return FakeResp({"items": [], "completeness_note": "Mistral reviewed."})

    with TestClient(app) as client:
        sess = client.get("/api/session").json()
        csrf = sess["csrf"]

        # use_ai=False skips external calls cleanly while running extended missing audit
        rules_only = client.post(
            "/api/analyze",
            headers={"x-csrf-token": csrf},
            json={
                "text": "REQUIREMENT NOTE - BAKERY ORDERING WEBSITE\nBudget: maximum INR 1,50,000.\nPayment by UPI only.",
                "channel": "Email",
                "consent": True,
                "use_ai": False,
            },
        )
        assert rules_only.status_code == 200
        assert rules_only.json()["analysis"]["ai_status"] == "not_analysed_yet"
        assert rules_only.json()["analysis"]["counts"]["missing"] >= 8
        assert captured_urls == []

        with patch("backend.gemini_client.httpx.AsyncClient", new=FakeAsyncClient):
            res = client.post(
                "/api/analyze",
                headers={"x-csrf-token": csrf},
                json={
                    "text": "Budget: maximum INR 1,50,000.\nPayment by UPI only.\nLaunch after Ganesh Chaturthi.",
                    "channel": "Email",
                    "consent": True,
                    "use_ai": True,
                },
            )
        assert res.status_code == 200
        analysis = res.json()["analysis"]
        assert analysis["ai_status"] == "analysed"
        assert analysis["ai_provider"] == "mistral"
        assert any("api.mistral.ai" in u for u in captured_urls)
        bad_item = next(i for i in analysis["items"] if "9,99,999" in i["statement"])
        assert bad_item["status"] == "UNCLEAR"
        assert "do not match verbatim quote" in (bad_item["dev_note"] or "")


def test_docs_endpoint_returns_platforms_rules_and_direct_caller(isolated_env):
    from backend.main import app

    with TestClient(app) as client:
        res = client.get("/api/docs")
        assert res.status_code == 200
        body = res.json()
        assert body["product"]["name"] == "BriefReady"
        assert set(["windows", "macos", "ubuntu"]).issubset(body["platforms"].keys())
        assert "regex_engine" in body["rules_setup"]
        assert "description" in body["direct_caller"]
        assert any(ep["path"] == "/api/docs" for ep in body["endpoints"])


