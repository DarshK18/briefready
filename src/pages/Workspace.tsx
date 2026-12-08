import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { emitRealtimeLocal, subscribeRealtime } from '../lib/realtime';
import { useAuth } from '../state/auth';
import { buildDraft, buildQuestionRows, completenessLabel } from '../lib/format';
import type {
  Analysis,
  DraftState,
  HistoryItem,
  Meta,
  ProjectSummary,
  QuestionRow,
  ReviewLogEntry,
  Status,
} from '../lib/types';
import { Panel } from '../components/Panel';
import { TopBar } from '../components/TopBar';
import { useToast } from '../components/Toast';
import { AnnotatedMessage, Legend } from '../components/workspace/AnnotatedMessage';
import { Triage, type Filter } from '../components/workspace/Triage';
import { DraftPanel } from '../components/workspace/DraftPanel';
import { HelpDeskChat } from '../components/HelpDeskChat';
import { ErrorLine, NoteLine } from '../components/ui';

const CHANNELS = ['WhatsApp', 'Slack', 'Email'];

const clampPanel = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

interface SavedWorkspaceState {
  snapshotId?: string;
  projectId?: string;
  channel?: string;
  text?: string;
}

function readWsState(key: string): SavedWorkspaceState {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as SavedWorkspaceState) : {};
  } catch {
    return {};
  }
}

function writeWsState(key: string, patch: SavedWorkspaceState) {
  try {
    const curr = readWsState(key);
    localStorage.setItem(key, JSON.stringify({ ...curr, ...patch }));
  } catch {
    // Ignore storage quota errors
  }
}

export default function Workspace() {
  const { user } = useAuth();
  return <WorkspaceInner key={user?.id || 'guest'} />;
}

function WorkspaceInner() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const wsKey = `br_ws_state_${user?.id || 'guest'}`;

  const [meta, setMeta] = useState<Meta | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectId, setProjectId] = useState<string>(() => readWsState(wsKey).projectId || '');
  const [manualProject, setManualProject] = useState(false);
  const [projectSnapshots, setProjectSnapshots] = useState<Analysis[]>([]);
  const [reviewLogs, setReviewLogs] = useState<ReviewLogEntry[]>([]);

  const [projectMode, setProjectMode] = useState<'none' | 'create' | 'rename' | 'modify'>('none');
  const [newProjName, setNewProjName] = useState('');
  const [newProjClient, setNewProjClient] = useState('');
  const [newProjChannel, setNewProjChannel] = useState('WhatsApp');
  const [newProjDate, setNewProjDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [editProjName, setEditProjName] = useState('');
  const [editProjClient, setEditProjClient] = useState('');
  const [editProjChannel, setEditProjChannel] = useState('WhatsApp');
  const [editProjDate, setEditProjDate] = useState('');

  const [setupKey, setSetupKey] = useState('');
  const [setupModel, setSetupModel] = useState('gemini-3.5-flash-lite');
  const [savingKey, setSavingKey] = useState(false);

  const [channel, setChannel] = useState<string>(
    () => readWsState(wsKey).channel || user?.default_channel || 'WhatsApp'
  );
  const [text, setText] = useState(() => readWsState(wsKey).text || '');
  const [analyzing, setAnalyzing] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [questions, setQuestions] = useState<QuestionRow[] | null>(null);
  const [filter, setFilter] = useState<Filter>('All');
  const [pane, setPane] = useState<'A' | 'B' | 'C'>('A');
  const [personFilter, setPersonFilter] = useState('All');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; target: 'card' | 'hl' } | null>(null);
  const [copyFallback, setCopyFallback] = useState<string | null>(null);
  const [colA, setColA] = useState(380);
  const [colB, setColB] = useState(540);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | null>(null);
  const copyStartRef = useRef<number | null>(null);
  const timedRef = useRef<string | null>(null);
  const restoredOnceRef = useRef(false);

  const loadProjectMeta = useCallback((pid?: string) => {
    if (!pid) {
      setProjectSnapshots([]);
      setReviewLogs([]);
      return;
    }
    api.projects
      .detail(pid)
      .then((res) => {
        setProjectSnapshots(res.snapshots);
        setReviewLogs(res.review_logs);
      })
      .catch(() => {});
  }, []);

  const applyAnalysis = useCallback(
    (next: Analysis) => {
      copyStartRef.current = Date.now();
      timedRef.current = null;
      setAnalysis(next);
      setDraft(buildDraft(next));
      setQuestions(buildQuestionRows(next));
      setText(next.original_text);
      setChannel(next.channel);
      setFilter('All');
      setActiveId(null);
      setFocus(null);
      if (next.project_id) {
        setProjectId(next.project_id);
        loadProjectMeta(next.project_id);
      }
      writeWsState(wsKey, {
        snapshotId: next.id,
        projectId: next.project_id || '',
        channel: next.channel,
        text: next.original_text,
      });
    },
    [loadProjectMeta, wsKey]
  );

  const refreshLists = useCallback(
    (restoreActive = false) => {
      api.meta()
        .then((m) => {
          setMeta(m);
          if (m.api_key?.model) setSetupModel(m.api_key.model);
        })
        .catch(() => setMeta(null));
      api.projects.list().then((r) => setProjects(r.projects)).catch(() => setProjects([]));
      api
        .listAnalyses()
        .then((r) => {
          setHistory(r.analyses);
          if (restoreActive && !restoredOnceRef.current && r.analyses.length > 0) {
            restoredOnceRef.current = true;
            const saved = readWsState(wsKey);
            const targetId =
              saved.snapshotId && r.analyses.some((a) => a.id === saved.snapshotId)
                ? saved.snapshotId
                : r.analyses[0].id;
            api
              .getAnalysis(targetId)
              .then((res) => applyAnalysis(res.analysis))
              .catch(() => {});
          }
        })
        .catch(() => setHistory([]));
    },
    [applyAnalysis, wsKey]
  );

  useEffect(() => {
    refreshLists(true);
    const unsub = subscribeRealtime(['analysis.created', 'snapshot.reviewed', 'outreach.updated'], () => {
      refreshLists(false);
    });
    return unsub;
  }, [refreshLists]);

  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`${focus.target}-${focus.id}`);
    if (el) el.scrollIntoView({ block: 'center' });
  }, [focus, pane]);

  function stopTimer() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  useEffect(() => () => stopTimer(), []);

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.projects.create({
        name: newProjName,
        client_name: newProjClient,
        channel: newProjChannel,
        date_received: newProjDate,
      });
      setProjects((prev) => [res.project, ...prev]);
      setProjectId(res.project.id);
      setManualProject(true);
      setChannel(res.project.channel);
      setProjectSnapshots([]);
      setReviewLogs([]);
      setProjectMode('none');
      setNewProjName('');
      setNewProjClient('');
      toast.show(`Project created: ${res.project.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create project.');
    }
  };

  const openProjectEditor = (mode: 'rename' | 'modify') => {
    const pid = projectId || analysis?.project_id;
    if (!pid) return;
    const active = projects.find((p) => p.id === pid);
    setEditProjName(active?.name || analysis?.project_name || '');
    setEditProjClient(active?.client_name || analysis?.client_name || '');
    setEditProjChannel(active?.channel || analysis?.channel || 'WhatsApp');
    setEditProjDate(active?.date_received || analysis?.date_received || new Date().toISOString().slice(0, 10));
    setProjectMode((curr) => (curr === mode ? 'none' : mode));
  };

  const saveProjectChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = projectId || analysis?.project_id;
    if (!pid) return;
    setError(null);
    try {
      const payload =
        projectMode === 'rename'
          ? { name: editProjName }
          : {
              name: editProjName,
              client_name: editProjClient,
              channel: editProjChannel,
              date_received: editProjDate,
            };
      const res = await api.projects.update(pid, payload);
      setProjects((prev) => prev.map((p) => (p.id === pid ? res.project : p)));
      if (analysis?.project_id === pid) {
        setAnalysis({
          ...analysis,
          project_name: res.project.name,
          client_name: res.project.client_name,
          channel: res.project.channel,
          date_received: res.project.date_received,
        });
      }
      setProjectMode('none');
      toast.show(projectMode === 'rename' ? `Renamed to ${res.project.name}` : `Updated ${res.project.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update project.');
    }
  };

  const exportActiveProject = async () => {
    const pid = projectId || analysis?.project_id;
    if (!pid) return;
    try {
      const data = await api.projects.exportJson(pid);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `briefready-project-${pid.slice(0, 8)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toast.show('Exported project JSON');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Project export failed.');
    }
  };

  const deleteActiveProject = async () => {
    const pid = projectId || analysis?.project_id;
    if (!pid) return;
    try {
      await api.projects.remove(pid);
      setProjects((prev) => prev.filter((p) => p.id !== pid));
      setProjectId('');
      setManualProject(false);
      setProjectSnapshots([]);
      setReviewLogs([]);
      if (analysis?.project_id === pid) {
        setAnalysis(null);
        setDraft(null);
        setQuestions(null);
        writeWsState(wsKey, { snapshotId: '', projectId: '' });
      }
      refreshLists();
      toast.show('Project and its vectors deleted');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete project.');
    }
  };

  const saveQuickGeminiSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKey(true);
    setError(null);
    try {
      await api.setupGemini(setupKey, setupModel);
      setSetupKey('');
      refreshLists();
      toast.show('Gemini key/model configured server-side');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not configure Gemini.');
    } finally {
      setSavingKey(false);
    }
  };

  const analyze = async () => {
    if (analyzing || !text.trim()) return;
    setError(null);
    setNotice(null);
    setAnalyzing(true);
    setElapsed(0);
    const controller = new AbortController();
    let timedOut = false;
    abortRef.current = controller;
    timerRef.current = window.setInterval(() => setElapsed((v) => v + 1), 1000);
    const safetyTimeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 60000);
    try {
      const projMeta = manualProject && projectId ? { project_id: projectId } : undefined;
      const res = await api.analyze(text, channel, true, controller.signal, undefined, undefined, projMeta);
      applyAnalysis(res.analysis);
      emitRealtimeLocal('analysis.created');
      if (res.analysis.ai_status === 'not_analysed_yet') {
        setNotice(
          res.analysis.ai_error ||
            'AI not analysed yet — showing deterministic rules and MiniLM matches.'
        );
      } else {
        setNotice(
          res.from_cache
            ? 'Served from cache — same message, glossary and config version.'
            : `Analyzed in ${res.passes} pass${res.passes === 1 ? '' : 'es'} · quota ${res.quota.used}/${res.quota.limit} today.`
        );
      }
      refreshLists();
      setPane('B');
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') {
        if (timedOut) {
          setError('Request timed out after 60s. Check backend logs or API key connectivity, then retry.');
        } else {
          setNotice('Canceled. The previous result is kept.');
        }
      } else {
        setError(e instanceof Error ? e.message : 'Analysis failed.');
      }
    } finally {
      window.clearTimeout(safetyTimeout);
      setAnalyzing(false);
      stopTimer();
      abortRef.current = null;
    }
  };

  const cancel = () => abortRef.current?.abort();

  const addToGlossary = async (term: string, meaning: string, status: 'vague' | 'clear' = 'vague') => {
    try {
      await api.glossary.save(term, meaning, status);
      toast.show(`Saved '${term}' (${status}) to glossary & Qdrant`);
    } catch {
      toast.show('Could not save the term');
    }
  };

  const handleReviewItem = async (
    itemId: string,
    payload: {
      action: 'edit' | 'override' | 'reject';
      status?: Status;
      statement?: string;
      dev_note?: string;
      reason?: string;
    }
  ) => {
    if (!analysis) return;
    try {
      const res = await api.reviewItem(analysis.id, { item_id: itemId, ...payload });
      setAnalysis(res.analysis);
      setDraft(buildDraft(res.analysis));
      loadProjectMeta(res.analysis.project_id);
      emitRealtimeLocal('snapshot.reviewed');
      toast.show(`Review logged (${payload.action})`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not update review.');
      throw e;
    }
  };

  const handleToggleBriefConfirm = async (
    itemId: string,
    resolved: boolean,
    confirmedValue: string,
    nextDraft: DraftState,
    nextQuestions: QuestionRow[]
  ) => {
    if (!analysis) return;
    try {
      await api.saveDraft(analysis.id, { draft: nextDraft, questions: nextQuestions });
      const existing = analysis.items.find((i) => i.id === itemId);
      if (existing) {
        const targetStatus: Status = resolved
          ? 'CONFIRMED'
          : existing.quote_verified
            ? 'UNCLEAR'
            : 'MISSING';
        if (existing.status !== targetStatus) {
          const res = await api.reviewItem(analysis.id, {
            item_id: itemId,
            action: 'override',
            status: targetStatus,
            dev_note: resolved ? confirmedValue : 'Reopened as to be confirmed',
            reason: resolved ? 'Confirmed with client in Brief' : 'Reopened in Brief',
          });
          setAnalysis({ ...res.analysis, draft: nextDraft });
          loadProjectMeta(res.analysis.project_id);
        }
      }
      toast.show(resolved ? 'Marked as confirmed' : 'Reopened as to be confirmed');
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not save confirmation.');
    }
  };

  const loadFromHistory = async (id: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.getAnalysis(id);
      applyAnalysis(res.analysis);
      emitRealtimeLocal('analysis.created');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open that analysis.');
    }
  };

  const handleSignOut = async () => {
    try {
      await api.logout();
    } catch {
      /* ignore */
    }
    api.setAuth(null, null);
    signOut();
    navigate('/login');
  };

  const startDrag = (which: 'a' | 'b') => (event: React.MouseEvent) => {
    event.preventDefault();
    const startX = event.clientX;
    const startA = colA;
    const startB = colB;
    const onMove = (move: MouseEvent) => {
      const delta = move.clientX - startX;
      if (which === 'a') setColA(clampPanel(startA + delta, 260, window.innerWidth - 780));
      else setColB(clampPanel(startB + delta, 300, window.innerWidth - 660));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.classList.remove('panel-resizing');
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    document.body.classList.add('panel-resizing');
  };

  const handleCopyAction = () => {
    const id = analysis?.id;
    if (!id || timedRef.current === id || copyStartRef.current === null) return;
    timedRef.current = id;
    const seconds = (Date.now() - copyStartRef.current) / 1000;
    api.timings.record(id, Math.round(seconds * 10) / 10).catch(() => {});
  };

  if (!user) return null;

  const canAnalyze = !analyzing && !!text.trim();

  const activeProjectId = projectId || analysis?.project_id || '';
  const sq = searchQuery.trim().toLowerCase();
  const matchedProjects = sq
    ? projects.filter((p) =>
        [p.name, p.client_name, p.channel].filter(Boolean).join(' ').toLowerCase().includes(sq)
      )
    : [];
  const matchedItemCount = sq && analysis
    ? analysis.items.filter((i) =>
        [i.statement, i.quote, i.unsettled_decision, i.dev_note, i.dimension, i.vague_term]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(sq)
      ).length
    : 0;

  return (
    <div className="workspace">
      <TopBar
        user={user}
        analysis={analysis}
        history={history}
        onHistory={loadFromHistory}
        onSignOut={handleSignOut}
      />
      {toast.node}

      <form
        className="search-bar"
        onSubmit={(e) => {
          e.preventDefault();
          setSearchQuery(searchInput.trim());
        }}
      >
        <input
          className="input search-input"
          type="search"
          aria-label="Search requirements, quotes, questions, or projects"
          placeholder="Search requirements, quotes, questions, or projects…"
          value={searchInput}
          onChange={(e) => {
            const val = e.target.value;
            setSearchInput(val);
            if (!val.trim()) setSearchQuery('');
          }}
        />
        <button type="submit" className="btn btn-small btn-accent">
          Search
        </button>
        {searchQuery ? (
          <>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setSearchInput('');
                setSearchQuery('');
              }}
            >
              Clear
            </button>
            <span className="mono muted search-meta">
              {matchedProjects.length} project{matchedProjects.length === 1 ? '' : 's'}
              {analysis ? ` · ${matchedItemCount} review item${matchedItemCount === 1 ? '' : 's'}` : ''}
            </span>
          </>
        ) : null}
      </form>

      {searchQuery && matchedProjects.length ? (
        <div className="search-projects">
          <span className="mono muted" style={{ fontSize: 11 }}>
            Matching projects:
          </span>
          {matchedProjects.map((p) => (
            <button
              key={p.id}
              type="button"
              className="btn btn-small search-chip"
              onClick={() => {
                setManualProject(true);
                setProjectId(p.id);
                if (p.latest_snapshot_id) void loadFromHistory(p.latest_snapshot_id);
                else loadProjectMeta(p.id);
              }}
            >
              {p.name} ({p.snapshot_count} ver)
            </button>
          ))}
        </div>
      ) : null}

      <div className="mobile-tabs">
        {(['A', 'B', 'C'] as const).map((key) => (
          <button
            key={key}
            type="button"
            className={`mobile-tab ${pane === key ? 'mobile-tab-active' : ''}`}
            onClick={() => setPane(key)}
          >
            {key === 'A' ? 'A · Request' : key === 'B' ? 'B · Review' : 'C · Brief'}
          </button>
        ))}
      </div>

      <div
        className="work-grid"
        data-tab={pane}
        style={{ '--col-a': `${colA}px`, '--col-b': `${colB}px` } as React.CSSProperties}
      >
        <div className="pane pane-a">
          <Panel title="A · Request & Original Wording">
            <div className="project-bar">
              <div className="outreach-controls" style={{ marginBottom: 6 }}>
                <select
                  className="input"
                  style={{ flex: 1, minWidth: 140 }}
                  aria-label="Active project"
                  value={projectId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setManualProject(Boolean(pid));
                    setProjectId(pid);
                    setProjectMode('none');
                    if (pid) {
                      const found = projects.find((p) => p.id === pid);
                      if (found?.latest_snapshot_id) void loadFromHistory(found.latest_snapshot_id);
                      else loadProjectMeta(pid);
                    } else {
                      setProjectSnapshots([]);
                      setReviewLogs([]);
                    }
                  }}
                >
                  <option value="">Auto-name / Match prompt…</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.client_name ? ` (${p.client_name})` : ''} · {p.snapshot_count} ver(s)
                    </option>
                  ))}
                </select>
              </div>

              <div className="outreach-actions" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() => setProjectMode((m) => (m === 'create' ? 'none' : 'create'))}
                >
                  {projectMode === 'create' ? 'Cancel' : '+ Create Project'}
                </button>
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={!activeProjectId}
                  onClick={() => openProjectEditor('rename')}
                >
                  {projectMode === 'rename' ? 'Cancel' : 'Rename'}
                </button>
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={!activeProjectId}
                  onClick={() => openProjectEditor('modify')}
                >
                  {projectMode === 'modify' ? 'Cancel' : 'Modify'}
                </button>
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={!activeProjectId}
                  onClick={deleteActiveProject}
                >
                  Delete
                </button>
                {activeProjectId ? (
                  <button type="button" className="btn btn-small" onClick={exportActiveProject}>
                    Export JSON
                  </button>
                ) : null}
              </div>

              {projectMode === 'create' ? (
                <form
                  onSubmit={createProject}
                  className="stack"
                  style={{ padding: 8, border: '1px solid var(--hair)', marginBottom: 10 }}
                >
                  <input
                    className="input"
                    placeholder="Project name *"
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    required
                    minLength={2}
                  />
                  <input
                    className="input"
                    placeholder="Client name"
                    value={newProjClient}
                    onChange={(e) => setNewProjClient(e.target.value)}
                  />
                  <div className="outreach-controls">
                    <select
                      className="input input-narrow"
                      value={newProjChannel}
                      onChange={(e) => setNewProjChannel(e.target.value)}
                    >
                      {CHANNELS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      className="input"
                      type="date"
                      value={newProjDate}
                      onChange={(e) => setNewProjDate(e.target.value)}
                    />
                    <button type="submit" className="btn btn-small btn-accent">
                      Create
                    </button>
                  </div>
                </form>
              ) : null}

              {projectMode === 'rename' ? (
                <form
                  onSubmit={saveProjectChanges}
                  className="outreach-controls"
                  style={{ padding: 8, border: '1px solid var(--hair)', marginBottom: 10 }}
                >
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    placeholder="New project name *"
                    value={editProjName}
                    onChange={(e) => setEditProjName(e.target.value)}
                    required
                    minLength={2}
                  />
                  <button type="submit" className="btn btn-small btn-accent">
                    Save name
                  </button>
                </form>
              ) : null}

              {projectMode === 'modify' ? (
                <form
                  onSubmit={saveProjectChanges}
                  className="stack"
                  style={{ padding: 8, border: '1px solid var(--hair)', marginBottom: 10 }}
                >
                  <input
                    className="input"
                    placeholder="Project name *"
                    value={editProjName}
                    onChange={(e) => setEditProjName(e.target.value)}
                    required
                    minLength={2}
                  />
                  <input
                    className="input"
                    placeholder="Client name"
                    value={editProjClient}
                    onChange={(e) => setEditProjClient(e.target.value)}
                  />
                  <div className="outreach-controls">
                    <select
                      className="input input-narrow"
                      value={editProjChannel}
                      onChange={(e) => setEditProjChannel(e.target.value)}
                    >
                      {CHANNELS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      className="input"
                      type="date"
                      value={editProjDate}
                      onChange={(e) => setEditProjDate(e.target.value)}
                    />
                    <button type="submit" className="btn btn-small btn-accent">
                      Save changes
                    </button>
                  </div>
                </form>
              ) : null}

              {projectSnapshots.length >= 1 ? (
                <div className="outreach-controls" style={{ marginBottom: 8 }}>
                  <span className="mono muted" style={{ fontSize: 11 }}>
                    Versions ({projectSnapshots.length}):
                  </span>
                  <select
                    className="input input-narrow"
                    aria-label="Project version history"
                    value={analysis?.id || ''}
                    onChange={(e) => {
                      if (e.target.value) void loadFromHistory(e.target.value);
                    }}
                  >
                    {projectSnapshots.map((s) => (
                      <option key={s.id} value={s.id}>
                        v{s.version} · {s.created_at.slice(0, 16).replace('T', ' ')} ({s.ready}%)
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            <div className="channel-row">
              {CHANNELS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`channel ${channel === c ? 'channel-active' : ''}`}
                  onClick={() => {
                    setChannel(c);
                    writeWsState(wsKey, { channel: c });
                  }}
                >
                  {c}
                </button>
              ))}
            </div>

            <textarea
              className="message-input"
              value={text}
              onChange={(e) => {
                const next = e.target.value;
                setText(next);
                writeWsState(wsKey, { text: next });
              }}
              placeholder="Paste the client's WhatsApp, Slack or email message here…"
              maxLength={meta?.max_chars || 20000}
            />

            <div className="intake-meta mono">
              {text.length}/{meta?.max_chars || 20000} chars · quota {meta?.quota_used ?? 0}/
              {meta?.daily_quota ?? 30} today
            </div>

            <div className="intake-actions">
              <button type="button" className="btn btn-accent" disabled={!canAnalyze} onClick={analyze}>
                Analyze Request
              </button>
              {analyzing ? (
                <>
                  <span className="loading-line mono">Analyzing… {elapsed}s</span>
                  <button type="button" className="btn" onClick={cancel}>
                    Cancel
                  </button>
                </>
              ) : null}
            </div>

            <div className="intake-status">
              {meta && !meta.api_key.configured ? (
                <div className="warn-line">
                  <div>
                    No Gemini API key configured. Analysis runs deterministic rules + MiniLM (`not analysed yet` for AI), or enter a key below:
                  </div>
                  <form onSubmit={saveQuickGeminiSetup} className="outreach-controls" style={{ marginTop: 6 }}>
                    <input
                      className="input"
                      type="password"
                      placeholder="GEMINI_API_KEY"
                      value={setupKey}
                      onChange={(e) => setSetupKey(e.target.value)}
                    />
                    <input
                      className="input input-narrow mono"
                      placeholder="Model (e.g. gemini-flash-latest)"
                      value={setupModel}
                      onChange={(e) => setSetupModel(e.target.value)}
                    />
                    <button type="submit" className="btn btn-small" disabled={savingKey || !setupKey.trim()}>
                      {savingKey ? 'Saving…' : 'Save key'}
                    </button>
                  </form>
                </div>
              ) : null}
              {analysis?.ai_status === 'not_analysed_yet' ? (
                <div className="error-row">
                  <span className="warn-line">
                    AI: not analysed yet ({analysis.ai_error || 'service unavailable'}). Rules results shown.
                  </span>
                  <button type="button" className="btn btn-small" onClick={analyze}>
                    Retry
                  </button>
                </div>
              ) : null}
              {error ? (
                <div className="error-row">
                  <ErrorLine message={error} />
                  <button type="button" className="btn btn-small" onClick={analyze}>
                    Retry
                  </button>
                </div>
              ) : null}
              <NoteLine message={notice} />
            </div>

            <div className="divider" />

            <h4 className="subhead mono">Original message · annotated</h4>
            {analysis ? (
              <>
                <AnnotatedMessage
                  analysis={analysis}
                  activeId={activeId}
                  onSelect={selectFromMessage}
                  searchQuery={searchQuery}
                />
                <Legend />
              </>
            ) : (
              <p className="empty-note mono">No analysis yet.</p>
            )}
          </Panel>
        </div>

        <div
          className="col-divider"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the intake panel"
          onMouseDown={startDrag('a')}
        />

        <div id="pane-b-extracted" className="pane pane-b">
          <Panel title="B · Review (Confirmed · Unclear · Missing)">
            {analysis ? (
              <div className="profile-badges">
                {analysis.profile?.project_type ? (
                  <span className="meta-chip">{analysis.profile.project_type}</span>
                ) : null}
                {analysis.profile?.domain ? (
                  <span className="meta-chip">{analysis.profile.domain}</span>
                ) : null}
                {analysis.profile?.size ? (
                  <span className="meta-chip">{analysis.profile.size} scope</span>
                ) : null}
                <span className="meta-chip meta-chip-accent">
                  Completeness: {completenessLabel(analysis.ready)}
                </span>
              </div>
            ) : null}

            {analysis?.unknown_terms?.length ? (
              <details className="compact-drawer" style={{ marginBottom: 10 }}>
                <summary className="compact-summary">
                  <span>Custom / Hinglish terms detected ({analysis.unknown_terms.length})</span>
                  <span className="compact-hint">tag</span>
                </summary>
                <div className="compact-body">
                  {analysis.unknown_terms.map((u) => (
                    <div key={u.term} className="outreach-controls" style={{ marginTop: 4 }}>
                      <span className="mono">{u.term}</span>
                      <button
                        type="button"
                        className="btn btn-small"
                        onClick={() => void addToGlossary(u.term, u.reason, 'vague')}
                      >
                        mark vague
                      </button>
                      <button
                        type="button"
                        className="btn btn-small"
                        onClick={() => void addToGlossary(u.term, 'Confirmed project term', 'clear')}
                      >
                        mark clear
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}

            {analysis ? (
              <>
                <Triage
                  analysis={analysis}
                  filter={filter}
                  onFilter={setFilter}
                  activeId={activeId}
                  onSelect={selectFromCard}
                  personFilter={personFilter}
                  onPersonFilter={setPersonFilter}
                  onAddToGlossary={(term, meaning, status) => void addToGlossary(term, meaning, status)}
                  onReviewItem={handleReviewItem}
                  searchQuery={searchQuery}
                />
                {reviewLogs.length ? (
                  <details style={{ marginTop: 12 }}>
                    <summary className="mono muted" style={{ cursor: 'pointer', fontSize: 11.5 }}>
                      Review change log ({reviewLogs.length})
                    </summary>
                    <div className="stack" style={{ marginTop: 6 }}>
                      {reviewLogs.slice(0, 15).map((r) => (
                        <div key={r.id} className="mono" style={{ fontSize: 11 }}>
                          {r.created_at.slice(0, 16).replace('T', ' ')} · {r.action} ({r.old_status} → {r.new_status})
                          {r.reason ? ` — ${r.reason}` : ''}
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}
              </>
            ) : (
              <p className="empty-note mono">Analyze a message to see the triage cards.</p>
            )}
          </Panel>
        </div>

        <div
          className="col-divider"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the triage panel"
          onMouseDown={startDrag('b')}
        />

        <div className="pane pane-c">
          <Panel title="C · Brief & Questions">
            {analysis && draft && questions ? (
              <DraftPanel
                analysis={analysis}
                draft={draft}
                setDraft={setDraft}
                questions={questions}
                setQuestions={setQuestions}
                onToast={toast.show}
                onCopyFail={setCopyFallback}
                onCopyAction={handleCopyAction}
                onToggleConfirm={handleToggleBriefConfirm}
                onFocusItems={() => {
                  setPane('B');
                  document.getElementById('pane-b-extracted')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                searchQuery={searchQuery}
              />
            ) : (
              <p className="empty-note mono">Analyze a message to build the brief and questions.</p>
            )}
          </Panel>
        </div>
      </div>

      {copyFallback ? (
        <div className="copy-fallback">
          <div className="copy-fallback-window">
            <div className="copy-fallback-head mono">
              <span>Copy is blocked here — select and copy manually</span>
              <button type="button" className="btn btn-small" onClick={() => setCopyFallback(null)}>
                close
              </button>
            </div>
            <textarea className="copy-fallback-text" readOnly value={copyFallback} />
          </div>
        </div>
      ) : null}

      <HelpDeskChat />
    </div>
  );

  function selectFromMessage(id: string) {
    setActiveId(id);
    setPane('B');
    setFocus({ id, target: 'card' });
  }

  function selectFromCard(id: string) {
    setActiveId(id);
    setPane('A');
    setFocus({ id, target: 'hl' });
  }
}
