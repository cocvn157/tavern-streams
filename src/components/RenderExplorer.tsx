import { useState } from 'react';
import { Globe, Code2 } from 'lucide-react';
import { TavernStreamsRealm } from '../engine/tavernStreamsRealm';
import { MarkdownRenderer } from './MarkdownRenderer';

interface RenderExplorerProps {
  realm: TavernStreamsRealm;
  version: number;
}

const PRESET_ROUTES = [
  { path: '', label: ': (Home)' },
  { path: 'stream/1', label: ':stream/1' },
  { path: 'stream/2', label: ':stream/2' },
  { path: 'split/1', label: ':split/1' },
  { path: 'audit', label: ':audit' },
  { path: 'safety', label: ':safety' },
];

export function RenderExplorer({ realm }: RenderExplorerProps) {
  const [routePath, setRoutePath] = useState('');
  const [rawMode, setRawMode] = useState(false);

  const rendered = realm.render(routePath);

  return (
    <div className="panel stack-md">
      <div className="panel-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="panel-title">Deterministic gnoweb Render(path) explorer</h2>
          <p className="panel-subtitle">
            Live multi-route markdown output matching gno/r/cocvn157/tavernstreams/render.gno
          </p>
        </div>

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setRawMode((v) => !v)}
        >
          {rawMode ? <Globe size={15} strokeWidth={1.5} /> : <Code2 size={15} strokeWidth={1.5} />}
          {rawMode ? 'Rendered preview' : 'Raw markdown'}
        </button>
      </div>

      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <div className="row-wrap">
          {PRESET_ROUTES.map((r) => (
            <button
              key={r.label}
              type="button"
              className={`btn btn-sm ${routePath === r.path ? 'btn-primary' : ''}`}
              onClick={() => setRoutePath(r.path)}
            >
              <span className="mono">{r.label}</span>
            </button>
          ))}
        </div>

        <div className="row-wrap" style={{ minWidth: 260 }}>
          <label htmlFor="render-path-input" className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            tavernstreams:
          </label>
          <input
            id="render-path-input"
            className="input mono"
            style={{ width: 170 }}
            value={routePath}
            placeholder="stream/1"
            onChange={(e) => setRoutePath(e.target.value)}
          />
        </div>
      </div>

      {rawMode ? (
        <pre className="code-block">{rendered}</pre>
      ) : (
        <MarkdownRenderer markdown={rendered} onNavigate={setRoutePath} />
      )}
    </div>
  );
}
