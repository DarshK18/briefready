import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { AdminNav } from '../../components/AdminNav';
import { Panel } from '../../components/Panel';
import { ErrorLine, NoteLine } from '../../components/ui';
import { scoreRequest, validateEvalFile } from '../../lib/eval';
import requestsFile from '../../../eval/requests.json';
import type { Analysis } from '../../lib/types';

interface Row {
  id: string;
  precision: number;
  recall: number;
  f1: number;
  unclearRecall: number;
  missingRecall: number;
  unverified: number;
  counts: { confirmed: number; unclear: number; missing: number };
  agreement: number;
  fromCache: boolean;
  error?: string;
}

const pct = (value: number) => `${Math.round(value * 100)}%`;

function download(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function Evaluation() {
  const validated = validateEvalFile(requestsFile as unknown as Record<string, unknown>);
  const [modelName, setModelName] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number; current: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [timings, setTimings] = useState<{ count: number; median: number | null } | null>(null);
  const cancelRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const [configVersion, setConfigVersion] = useState<number | null>(null);

  useEffect(() => {
    api.admin
      .config()
      .then((res) => setModelName(res.config.gemini.model))
      .catch(() => setModelName(''));
    api.timings
      .summary()
      .then(setTimings)
      .catch(() => setTimings(null));
  }, []);

  const run = async () => {
    if (running || validated.errors.length) return;
    setRunning(true);
    setError(null);
    setNote(null);
    setRows([]);
    cancelRef.current = false;
    const collected: Row[] = [];
    try {
      for (let index = 0; index < validated.requests.length; index++) {
        if (cancelRef.current) break;
        const entry = validated.requests[index];
        setProgress({ done: index, total: validated.requests.length, current: entry.id });
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const res = await api.analyze(entry.text, 'Email', true, controller.signal);
          const analysis: Analysis = res.analysis;
          if (analysis.config_version) setConfigVersion(analysis.config_version);
          const score = scoreRequest(analysis, entry.expected);
          collected.push({
            id: entry.id,
            ...score,
            fromCache: res.from_cache,
          });
          setRows([...collected]);
        } catch (e) {
          if ((e as { name?: string })?.name === 'AbortError') break;
          const message = e instanceof Error ? e.message : 'analysis failed';
          // Quota or Gemini outage: stop the whole run.
          setError(`Stopped at ${entry.id}: ${message}`);
          break;
        } finally {
          abortRef.current = null;
        }
      }
      setProgress(null);
      if (!cancelRef.current && !error) setNote('Run finished.');
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };

  const cancel = () => {
    cancelRef.current = true;
    abortRef.current?.abort();
    setNote('Run cancelled.');
  };

  const completed = rows.filter((r) => !r.error);
  const meanF1 = completed.length ? completed.reduce((sum, r) => sum + r.f1, 0) / completed.length : 0;
  const meanUnclear = completed.length
    ? completed.reduce((sum, r) => sum + r.unclearRecall, 0) / completed.length
    : 0;
  const agreement = (meanF1 + meanUnclear) / 2;
  const pass = agreement >= 0.85;
  const [date] = useState(() => new Date().toISOString());

  const exportJson = () => {
    const payload = {
      date,
      model: modelName,
      config_version: configVersion,
      agreement: Number(agreement.toFixed(4)),
      threshold: 0.85,
      result: pass ? 'pass' : 'fail',
      requests: rows.map((r) => ({
        id: r.id,
        confirmed_precision: Number(r.precision.toFixed(4)),
        confirmed_recall: Number(r.recall.toFixed(4)),
        confirmed_f1: Number(r.f1.toFixed(4)),
        unclear_recall: Number(r.unclearRecall.toFixed(4)),
        missing_recall: Number(r.missingRecall.toFixed(4)),
        unverified_confirmed: r.unverified,
        counts: r.counts,
        agreement: Number(r.agreement.toFixed(4)),
        from_cache: r.fromCache,
        error: r.error || null,
      })),
    };
    download(JSON.stringify(payload, null, 2), 'briefready-eval.json', 'application/json');
  };

  const exportCsv = () => {
    const lines = [
      `date,${date}`,
      `model,${modelName}`,
      `config_version,${configVersion ?? ''}`,
      `agreement,${(agreement * 100).toFixed(1)}%`,
      `result,${pass ? 'pass' : 'fail'}`,
      '',
      'id,confirmed_precision,confirmed_recall,confirmed_f1,unclear_recall,missing_recall,unverified_confirmed,from_cache,error',
      ...rows.map((r) =>
        [
          r.id,
          r.precision.toFixed(4),
          r.recall.toFixed(4),
          r.f1.toFixed(4),
          r.unclearRecall.toFixed(4),
          r.missingRecall.toFixed(4),
          r.unverified,
          r.fromCache,
          `"${(r.error || '').replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ].join('\n');
    download(lines, 'briefready-eval.csv', 'text/csv');
  };

  return (
    <div className="screen">
      <AdminNav />
      <ErrorLine message={validated.errors.length ? `eval/requests.json: ${validated.errors.join('; ')}` : null} />
      <ErrorLine message={error} />
      <NoteLine message={note} />

      <div className="config-panels">
        <Panel title="Evaluation · labelled set" className="panel-wide">
          <p className="panel-copy">
            {validated.errors.length
              ? 'Fix the format errors above, then rebuild.'
              : `${validated.requests.length} labelled request(s) in eval/requests.json. Each one runs through the real analysis (both Gemini calls), one at a time, respecting the daily quota and the cache.`}
          </p>
          <div className="outreach-actions">
            <button type="button" className="btn btn-accent" onClick={run} disabled={running || !!validated.errors.length}>
              {running ? 'Running…' : 'Run evaluation'}
            </button>
            {running ? (
              <>
                <span className="loading-line mono">
                  {progress ? `${progress.done + 1} / ${progress.total} · ${progress.current}` : 'starting…'}
                </span>
                <button type="button" className="btn" onClick={cancel}>
                  Cancel
                </button>
              </>
            ) : null}
          </div>
        </Panel>

        <Panel title="Report" className="panel-wide">
          {rows.length ? (
            <>
              <p className="panel-copy mono">
                agreement {pct(agreement)} (confirmed F1 {pct(meanF1)} · unclear recall {pct(meanUnclear)}) —{' '}
                <span className={pass ? 'model-check-ok' : 'model-check-bad'}>{pass ? 'PASS' : 'FAIL'}</span> against 85%
              </p>
              <table className="table">
                <thead>
                  <tr>
                    <th>id</th>
                    <th>conf. precision</th>
                    <th>conf. recall</th>
                    <th>conf. F1</th>
                    <th>unclear recall</th>
                    <th>missing recall</th>
                    <th>unverified</th>
                    <th>items c/u/m</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="mono">{r.id}</td>
                      <td className="mono">{pct(r.precision)}</td>
                      <td className="mono">{pct(r.recall)}</td>
                      <td className="mono">{pct(r.f1)}</td>
                      <td className="mono">{pct(r.unclearRecall)}</td>
                      <td className="mono">{pct(r.missingRecall)}</td>
                      <td className={`mono ${r.unverified ? 'model-check-bad' : ''}`}>{r.unverified}</td>
                      <td className="mono">
                        {r.counts.confirmed}/{r.counts.unclear}/{r.counts.missing}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="outreach-actions">
                <button type="button" className="btn" onClick={exportCsv}>
                  Export CSV
                </button>
                <button type="button" className="btn" onClick={exportJson}>
                  Export JSON
                </button>
                <span className="mono muted">
                  {date.slice(0, 10)} · {modelName} · config v{configVersion ?? '—'}
                </span>
              </div>
            </>
          ) : (
            <p className="empty-note mono">No results yet — run the evaluation.</p>
          )}
        </Panel>

        <Panel title="T3 · time to first copy" className="panel-wide">
          {timings ? (
            <p className="panel-copy mono">
              {timings.count} timing(s) · median {timings.median ?? '—'} s from analysis finished to the first Copy
              Brief or Copy Questions click. Message text is never recorded.
            </p>
          ) : (
            <p className="empty-note mono">No timings recorded yet.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
