import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { AdminNav } from '../../components/AdminNav';
import { Panel } from '../../components/Panel';
import { ErrorLine, LoadingLine, NoteLine } from '../../components/ui';
import { fmtDate } from '../../lib/format';
import type { AdminConfig, ConfigVersion, Preset } from '../../lib/types';

const CHANNELS = ['WhatsApp', 'Slack', 'Email'];

export default function AdminConfig() {
  const [version, setVersion] = useState<number | null>(null);
  const [instructions, setInstructions] = useState('');
  const [dimensions, setDimensions] = useState<{ id: string; name: string; enabled: boolean }[]>([]);
  const [model, setModel] = useState('');
  const [temperature, setTemperature] = useState('0.1');
  const [maxChars, setMaxChars] = useState('20000');
  const [timeoutSeconds, setTimeoutSeconds] = useState('60');
  const [apiKey, setApiKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [keyInfo, setKeyInfo] = useState<{ source: string; masked: string } | null>(null);
  const [weights, setWeights] = useState({ confirmed: '1', unclear: '0.25', missing: '0' });
  const [presets, setPresets] = useState<Preset[]>([]);
  const [quota, setQuota] = useState('30');
  const [sendCap, setSendCap] = useState('20');
  const [versions, setVersions] = useState<ConfigVersion[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [modelsNote, setModelsNote] = useState<string | null>(null);
  const [modelCheck, setModelCheck] = useState<{ ok: boolean; message: string } | null>(null);
  const [checking, setChecking] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadVersions = () => {
    api.admin
      .configVersions()
      .then((res) => setVersions(res.versions))
      .catch(() => {});
  };

  const applyConfig = (cfg: AdminConfig) => {
    setVersion(cfg.version);
    setInstructions(cfg.analyst_instructions);
    setDimensions(cfg.dimensions.map((d) => ({ ...d })));
    setModel(cfg.gemini.model);
    setTemperature(String(cfg.gemini.temperature));
    setMaxChars(String(cfg.gemini.max_message_chars));
    setTimeoutSeconds(String(cfg.gemini.timeout_seconds));
    setWeights({
      confirmed: String(cfg.weights.confirmed),
      unclear: String(cfg.weights.unclear),
      missing: String(cfg.weights.missing),
    });
    setPresets(cfg.presets.map((p) => ({ ...p })));
    setQuota(String(cfg.daily_quota));
    setSendCap(String(cfg.daily_send_cap ?? 20));
    setKeyInfo(cfg.api_key);
  };

  useEffect(() => {
    api.admin
      .config()
      .then((res) => applyConfig(res.config))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the config.'))
      .finally(() => setLoading(false));
    loadVersions();
    api.admin
      .models()
      .then((res) => {
        setModels(res.models || []);
        setModelsNote(res.note || null);
      })
      .catch(() => setModelsNote('Model list unavailable. The current model is still selectable.'));
  }, []);

  const save = async () => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const res = await api.admin.saveConfig(
        {
          analyst_instructions: instructions,
          dimensions,
          gemini: {
            model,
            temperature: Number(temperature),
            max_message_chars: Number(maxChars),
            timeout_seconds: Number(timeoutSeconds),
          },
          weights: {
            confirmed: Number(weights.confirmed),
            unclear: Number(weights.unclear),
            missing: Number(weights.missing),
          },
          presets,
          daily_quota: Number(quota),
          daily_send_cap: Number(sendCap),
          gemini_api_key: apiKey,
        },
        clearKey
      );
      applyConfig(res.config);
      setApiKey('');
      setClearKey(false);
      setNote(`Saved as version ${res.config.version}.`);
      loadVersions();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the config.');
    } finally {
      setBusy(false);
    }
  };

  const restore = async (target: number) => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const res = await api.admin.restoreConfig(target);
      applyConfig(res.config);
      setNote(`Restored version ${target} as version ${res.config.version}.`);
      loadVersions();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore that version.');
    } finally {
      setBusy(false);
    }
  };

  const checkModel = async (id: string) => {
    if (!id) return;
    setChecking(true);
    setModelCheck(null);
    try {
      const res = await api.admin.checkModel(id);
      setModelCheck({ ok: res.ok, message: res.message });
    } catch (e) {
      setModelCheck({ ok: false, message: e instanceof Error ? e.message : 'test call failed' });
    } finally {
      setChecking(false);
    }
  };

  const selectModel = (id: string) => {
    setModel(id);
    void checkModel(id);
  };

  const moveDimension = (index: number, delta: number) => {
    const next = [...dimensions];
    const to = index + delta;
    if (to < 0 || to >= next.length) return;
    const [row] = next.splice(index, 1);
    next.splice(to, 0, row);
    setDimensions(next);
  };

  if (loading) {
    return (
      <div className="screen">
        <AdminNav />
        <LoadingLine label="Loading…" />
      </div>
    );
  }

  return (
    <div className="screen screen-config">
      <AdminNav />
      <ErrorLine message={error} />
      <NoteLine message={note} />

      <div className="config-panels">
        <Panel title="1 · Analyst instructions (Call 1 system prompt)" className="panel-wide">
          <textarea
            className="message-input config-instructions"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
          <p className="panel-copy">Sent to Gemini as the system prompt. Quotes must stay character for character.</p>
        </Panel>

        <Panel title="2 · Dimensions">
          {dimensions.map((dim, index) => (
            <div className="dim-row" key={dim.id}>
              <input
                type="checkbox"
                checked={dim.enabled}
                onChange={(e) =>
                  setDimensions(
                    dimensions.map((d, i) => (i === index ? { ...d, enabled: e.target.checked } : d))
                  )
                }
              />
              <input
                className="input dim-name"
                value={dim.name}
                onChange={(e) =>
                  setDimensions(
                    dimensions.map((d, i) => (i === index ? { ...d, name: e.target.value } : d))
                  )
                }
              />
              <button className="btn btn-small" type="button" onClick={() => moveDimension(index, -1)}>
                &uarr;
              </button>
              <button className="btn btn-small" type="button" onClick={() => moveDimension(index, 1)}>
                &darr;
              </button>
              <button
                className="btn btn-small"
                type="button"
                onClick={() => setDimensions(dimensions.filter((_, i) => i !== index))}
              >
                remove
              </button>
            </div>
          ))}
          <button
            className="btn btn-small"
            type="button"
            onClick={() =>
              setDimensions([
                ...dimensions,
                { id: `dim_${Date.now().toString(36)}`, name: 'New dimension', enabled: true },
              ])
            }
          >
            + add dimension
          </button>
          <p className="panel-copy">The order builds the response schema.</p>
        </Panel>

        <Panel title="3 · Gemini settings">
          <div className="config-fields">
            <div className="field">
              <label className="field-name" htmlFor="cfg-model">
                Model
              </label>
              <select
                id="cfg-model"
                className="input mono"
                value={model}
                onChange={(e) => selectModel(e.target.value)}
              >
                {(models.includes(model) ? models : [model, ...models]).map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
              {modelsNote ? <span className="field-hint">{modelsNote}</span> : null}
              {checking ? <span className="field-hint">Checking whether this model responds…</span> : null}
              {modelCheck ? (
                <span className={`field-hint model-check ${modelCheck.ok ? 'model-check-ok' : 'model-check-bad'}`}>
                  {modelCheck.ok ? 'Available — ' : 'Not available — '}
                  {modelCheck.message}
                </span>
              ) : null}
              <button type="button" className="btn btn-small" onClick={() => void checkModel(model)} disabled={checking}>
                Test this model now
              </button>
            </div>
            <label className="field">
              <span className="field-name">Temperature</span>
              <input className="input" value={temperature} onChange={(e) => setTemperature(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-name">Max message characters</span>
              <input className="input" value={maxChars} onChange={(e) => setMaxChars(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-name">Timeout (seconds)</span>
              <input className="input" value={timeoutSeconds} onChange={(e) => setTimeoutSeconds(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span className="field-name">Gemini API key (optional)</span>
            <input
              className="input mono"
              type="password"
              placeholder={keyInfo?.masked ? `stored: ${keyInfo.masked}` : 'not stored'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
            <span className="field-hint">
              {keyInfo?.source === 'env'
                ? 'A key from the server environment is already in use; this field is ignored.'
                : 'Used only when GEMINI_API_KEY is not set server-side. Stored server-side, never shown again.'}
            </span>
          </label>
          <label className="check-inline">
            <input type="checkbox" checked={clearKey} onChange={(e) => setClearKey(e.target.checked)} />
            <span>Remove the stored key</span>
          </label>
        </Panel>

        <Panel title="4 · Readiness weights">
          <div className="config-fields">
            <label className="field">
              <span className="field-name">Confirmed</span>
              <input className="input" value={weights.confirmed} onChange={(e) => setWeights({ ...weights, confirmed: e.target.value })} />
            </label>
            <label className="field">
              <span className="field-name">Unclear</span>
              <input className="input" value={weights.unclear} onChange={(e) => setWeights({ ...weights, unclear: e.target.value })} />
            </label>
            <label className="field">
              <span className="field-name">Missing</span>
              <input className="input" value={weights.missing} onChange={(e) => setWeights({ ...weights, missing: e.target.value })} />
            </label>
          </div>
          <p className="panel-copy">Readiness = round(100 × (w_conf·confirmed + w_unc·unclear + w_miss·missing) / items).</p>
        </Panel>

        <Panel title="5 · Sample presets">
          {presets.map((preset, index) => (
            <div className="preset-block" key={preset.id}>
              <div className="preset-head">
                <input
                  className="input preset-name"
                  value={preset.name}
                  onChange={(e) =>
                    setPresets(presets.map((p, i) => (i === index ? { ...p, name: e.target.value } : p)))
                  }
                />
                <select
                  className="input input-narrow"
                  value={preset.channel}
                  onChange={(e) =>
                    setPresets(presets.map((p, i) => (i === index ? { ...p, channel: e.target.value } : p)))
                  }
                >
                  {CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button className="btn btn-small" type="button" onClick={() => setPresets(presets.filter((_, i) => i !== index))}>
                  remove
                </button>
              </div>
              <textarea
                className="message-input"
                value={preset.text}
                onChange={(e) =>
                  setPresets(presets.map((p, i) => (i === index ? { ...p, text: e.target.value } : p)))
                }
              />
            </div>
          ))}
          <button
            className="btn btn-small"
            type="button"
            onClick={() =>
              setPresets([
                ...presets,
                { id: `preset_${Date.now().toString(36)}`, name: 'New preset', channel: 'WhatsApp', text: '' },
              ])
            }
          >
            + add preset
          </button>
          <p className="panel-copy">Input text only: presets just fill the textbox.</p>
        </Panel>

        <Panel title="6 · Daily limits per user">
          <label className="field">
            <span className="field-name">Analyses per day</span>
            <input className="input input-narrow" value={quota} onChange={(e) => setQuota(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-name">Outreach sends per day</span>
            <input className="input input-narrow" value={sendCap} onChange={(e) => setSendCap(e.target.value)} />
          </label>
        </Panel>

        <Panel title="Version history (last 10)" className="panel-wide">
          <table className="table">
            <thead>
              <tr>
                <th>version</th>
                <th>saved</th>
                <th>model</th>
                <th>dims</th>
                <th>presets</th>
                <th>quota</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {versions.map((row) => (
                <tr key={row.version}>
                  <td className="mono">v{row.version}</td>
                  <td>{fmtDate(row.created_at)}</td>
                  <td className="mono">{row.model}</td>
                  <td className="mono">{row.dimensions}</td>
                  <td className="mono">{row.presets}</td>
                  <td className="mono">{row.daily_quota}</td>
                  <td>
                    {row.version === version ? (
                      <span className="mono muted">current</span>
                    ) : (
                      <button className="btn btn-small" type="button" onClick={() => restore(row.version)} disabled={busy}>
                        restore
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      <div className="save-bar">
        <span className="mono muted">config v{version ?? '—'}</span>
        <button className="btn btn-accent" type="button" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save as new version'}
        </button>
      </div>
    </div>
  );
}
