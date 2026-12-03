import { useState } from 'react';
import { Split, Send, Plus, Trash2 } from 'lucide-react';
import {
  CallContext,
  DEMO_ACTORS,
  SplitRecord,
  TavernStreamsRealm,
} from '../engine/tavernStreamsRealm';

interface SplitsWorkbenchProps {
  realm: TavernStreamsRealm;
  splits: SplitRecord[];
  selectedSplitId: number;
  onSelectSplit: (id: number) => void;
  activeActor: string;
  isCodeRealmActor: boolean;
  onExecute: (label: string, fn: () => string) => void;
}

const WATERFALL_COLORS = ['#1D4ED8', '#059669', '#0F172A', '#B45309', '#475569'];

export function SplitsWorkbench({
  realm,
  splits,
  selectedSplitId,
  onSelectSplit,
  activeActor,
  isCodeRealmActor,
  onExecute,
}: SplitsWorkbenchProps) {
  const [distAmount, setDistAmount] = useState('1000001');
  const [newTitle, setNewTitle] = useState('Ecosystem Revenue Split');
  const [draftRows, setDraftRows] = useState<Array<{ address: string; bps: string }>>([
    { address: DEMO_ACTORS.recipientA, bps: '5000' },
    { address: DEMO_ACTORS.recipientB, bps: '3000' },
    { address: DEMO_ACTORS.recipientC, bps: '2000' },
  ]);

  const selected = splits.find((s) => s.id === selectedSplitId) ?? splits[0];
  const draftSum = draftRows.reduce((acc, r) => acc + (Number.parseInt(r.bps, 10) || 0), 0);

  const buildCtx = (sentUgnot = 0): CallContext => ({
    isUserCall: !isCodeRealmActor,
    caller: activeActor,
    sentUgnot,
  });

  // Preview waterfall distribution for current distAmount
  const parsedAmount = Math.max(0, Number.parseInt(distAmount, 10) || 0);
  const previewShares = selected
    ? (() => {
        const base = selected.recipients.map((r) =>
          Math.floor((parsedAmount * r.basisPoints) / 10000),
        );
        const sumBase = base.reduce((a, b) => a + b, 0);
        const dust = Math.max(0, parsedAmount - sumBase);
        return selected.recipients.map((r, idx) => ({
          ...r,
          previewPayout: base[idx] + (idx === 0 ? dust : 0),
          dustApplied: idx === 0 ? dust : 0,
        }));
      })()
    : [];

  const handleDistribute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    onExecute('DistributeSplit', () => {
      const res = realm.distributeSplit(buildCtx(parsedAmount), selected.id);
      return `Distributed ${res.amount.toLocaleString()} ugnot across ${selected.recipients.length} recipients (primary dust=${res.dust} ugnot)`;
    });
  };

  const handleCreateSplit = (e: React.FormEvent) => {
    e.preventDefault();
    onExecute('CreateSplit', () => {
      const addrs = draftRows.map((r) => r.address.trim()).join(',');
      const bps = draftRows.map((r) => r.bps.trim()).join(',');
      const newId = realm.createSplit(buildCtx(0), newTitle, addrs, bps);
      onSelectSplit(newId);
      return `Split #${newId} registered (${draftRows.length} recipients, 10000 BPS exact)`;
    });
  };

  return (
    <div className="two-col-asymmetric">
      <div className="panel stack-md">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">Proportional treasury split waterfall</h2>
            <p className="panel-subtitle">
              Exact 10000 BPS distribution with deterministic primary-slot dust conservation
            </p>
          </div>
          {splits.length > 0 && (
            <select
              aria-label="Select treasury split"
              className="select"
              style={{ width: 'auto', minWidth: 220 }}
              value={selected?.id ?? ''}
              onChange={(e) => onSelectSplit(Number(e.target.value))}
            >
              {splits.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  #{sp.id} {sp.title}
                </option>
              ))}
            </select>
          )}
        </div>

        {selected && (
          <>
            <div className="stack-sm">
              <div className="waterfall-bar" role="img" aria-label="Split basis point distribution">
                {selected.recipients.map((r, idx) => (
                  <div
                    key={r.address}
                    title={`${r.address}: ${(r.basisPoints / 100).toFixed(2)}%`}
                    style={{
                      width: `${r.basisPoints / 100}%`,
                      backgroundColor: WATERFALL_COLORS[idx % WATERFALL_COLORS.length],
                    }}
                  />
                ))}
              </div>
              <div className="row-wrap" style={{ justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)' }}>
                <span>
                  Cumulative distributed:{' '}
                  <strong className="mono">{selected.totalDistributedUgnot.toLocaleString()} ugnot</strong>
                </span>
                <span className="mono">{selected.distributionCount} distributions</span>
              </div>
            </div>

            <form onSubmit={handleDistribute} className="row-wrap" style={{ alignItems: 'flex-end' }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <label htmlFor="split-distribute-amount" className="field-label">
                  Amount to distribute (ugnot) — prime 1,000,001 tests dust routing
                </label>
                <input
                  id="split-distribute-amount"
                  className="input mono"
                  type="number"
                  min={1}
                  value={distAmount}
                  onChange={(e) => setDistAmount(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary">
                <Send size={15} strokeWidth={1.5} />
                Distribute ugnot
              </button>
            </form>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Slot</th>
                    <th>Recipient</th>
                    <th className="num-col">BPS</th>
                    <th className="num-col">Share</th>
                    <th className="num-col">Preview payout</th>
                    <th className="num-col">Total received</th>
                  </tr>
                </thead>
                <tbody>
                  {previewShares.map((r, idx) => (
                    <tr key={r.address}>
                      <td>
                        <span className="row-wrap" style={{ gap: 6 }}>
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 999,
                              backgroundColor: WATERFALL_COLORS[idx % WATERFALL_COLORS.length],
                            }}
                          />
                          <span className="mono">#{idx}</span>
                          {idx === 0 && <span className="badge badge-neutral">dust slot</span>}
                        </span>
                      </td>
                      <td className="mono" style={{ fontSize: 12 }}>
                        {r.address}
                      </td>
                      <td className="num-col">{r.basisPoints}</td>
                      <td className="num-col">{(r.basisPoints / 100).toFixed(2)}%</td>
                      <td className="num-col" style={{ color: 'var(--emerald)', fontWeight: 500 }}>
                        {r.previewPayout.toLocaleString()}
                        {r.dustApplied > 0 ? ` (+${r.dustApplied})` : ''}
                      </td>
                      <td className="num-col">{r.totalReceivedUgnot.toLocaleString()} ugnot</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <form className="panel stack-sm" onSubmit={handleCreateSplit}>
        <div className="panel-header" style={{ marginBottom: 8 }}>
          <div>
            <h2 className="panel-title">Register new BPS split</h2>
            <p className="panel-subtitle">Recipients must be distinct and sum to 10000 BPS</p>
          </div>
          <span className={`badge ${draftSum === 10000 ? 'badge-streaming' : 'badge-canceled'}`}>
            {draftSum} / 10000 BPS
          </span>
        </div>

        <div>
          <label htmlFor="new-split-title" className="field-label">
            Split title
          </label>
          <input
            id="new-split-title"
            className="input"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            required
          />
        </div>

        <div className="stack-sm">
          {draftRows.map((row, idx) => (
            <div key={idx} className="row-wrap" style={{ alignItems: 'flex-end' }}>
              <div style={{ flex: 1, minWidth: 160 }}>
                <label className="field-label">Recipient #{idx}</label>
                <input
                  className="input mono"
                  value={row.address}
                  onChange={(e) => {
                    const next = [...draftRows];
                    next[idx] = { ...next[idx], address: e.target.value };
                    setDraftRows(next);
                  }}
                />
              </div>
              <div style={{ width: 96 }}>
                <label className="field-label">BPS</label>
                <input
                  className="input mono"
                  type="number"
                  min={1}
                  max={10000}
                  value={row.bps}
                  onChange={(e) => {
                    const next = [...draftRows];
                    next[idx] = { ...next[idx], bps: e.target.value };
                    setDraftRows(next);
                  }}
                />
              </div>
              {draftRows.length > 2 && (
                <button
                  type="button"
                  aria-label={`Remove recipient ${idx}`}
                  className="btn btn-sm"
                  onClick={() => setDraftRows(draftRows.filter((_, i) => i !== idx))}
                >
                  <Trash2 size={14} strokeWidth={1.5} />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: 8 }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={draftRows.length >= 16}
            onClick={() =>
              setDraftRows([...draftRows, { address: DEMO_ACTORS.stranger, bps: '1000' }])
            }
          >
            <Plus size={14} strokeWidth={1.5} />
            Add recipient
          </button>

          <button type="submit" className="btn btn-primary">
            <Split size={15} strokeWidth={1.5} />
            Create split
          </button>
        </div>
      </form>
    </div>
  );
}
