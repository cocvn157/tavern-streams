import { useState } from 'react';
import { FastForward, Plus, ArrowDownToLine, Ban } from 'lucide-react';
import {
  CallContext,
  DEMO_ACTORS,
  StreamStatus,
  StreamView,
  TavernStreamsRealm,
} from '../engine/tavernStreamsRealm';
import { VestingCurveChart } from './VestingCurveChart';

interface StreamsWorkbenchProps {
  realm: TavernStreamsRealm;
  streams: StreamView[];
  selectedStreamId: number;
  onSelectStream: (id: number) => void;
  activeActor: string;
  isCodeRealmActor: boolean;
  onExecute: (label: string, fn: () => string) => void;
}

function statusBadgeClass(status: StreamStatus): string {
  switch (status) {
    case 'STREAMING':
      return 'badge badge-streaming';
    case 'PENDING_CLIFF':
      return 'badge badge-pending';
    case 'VESTED':
    case 'COMPLETED':
      return 'badge badge-completed';
    case 'CANCELED':
      return 'badge badge-canceled';
  }
}

export function StreamsWorkbench({
  realm,
  streams,
  selectedStreamId,
  onSelectStream,
  activeActor,
  isCodeRealmActor,
  onExecute,
}: StreamsWorkbenchProps) {
  const [title, setTitle] = useState('Ecosystem Tooling Grant');
  const [note, setNote] = useState('Linear block-height grant with 40-block cliff');
  const [recipient, setRecipient] = useState(DEMO_ACTORS.recipientA);
  const [depositUgnot, setDepositUgnot] = useState('1200000');
  const [startOffset, setStartOffset] = useState('0');
  const [cliffOffset, setCliffOffset] = useState('40');
  const [durationBlocks, setDurationBlocks] = useState('160');
  const [cancelable, setCancelable] = useState(true);

  const selected = streams.find((s) => s.id === selectedStreamId) ?? streams[0];

  const buildCtx = (sentUgnot = 0): CallContext => ({
    isUserCall: !isCodeRealmActor,
    caller: activeActor,
    sentUgnot,
  });

  const handleCreateStream = (e: React.FormEvent) => {
    e.preventDefault();
    onExecute('CreateStream', () => {
      const start = realm.blockHeight + Math.max(0, Number.parseInt(startOffset, 10) || 0);
      const cliff = start + Math.max(0, Number.parseInt(cliffOffset, 10) || 0);
      const end = start + Math.max(1, Number.parseInt(durationBlocks, 10) || 100);
      const deposit = Number.parseInt(depositUgnot, 10) || 0;
      const newId = realm.createStream(
        buildCtx(deposit),
        title,
        note,
        recipient,
        start,
        cliff,
        end,
        cancelable,
      );
      onSelectStream(newId);
      return `Stream #${newId} locked ${deposit.toLocaleString()} ugnot (#${start} -> #${end}, cliff #${cliff})`;
    });
  };

  return (
    <div className="two-col-asymmetric">
      <div className="stack-md">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Vesting schedule &amp; block-height curve</h2>
              <p className="panel-subtitle">
                Inspect cliff lock, linear release slope, and pro-rata cancel conservation
              </p>
            </div>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  onExecute('SkipHeights(+10)', () => {
                    const h = realm.skipHeights(10);
                    return `Chain advanced to block #${h}`;
                  })
                }
              >
                <FastForward size={15} strokeWidth={1.5} />
                +10 blocks
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  onExecute('SkipHeights(+50)', () => {
                    const h = realm.skipHeights(50);
                    return `Chain advanced to block #${h}`;
                  })
                }
              >
                <FastForward size={15} strokeWidth={1.5} />
                +50 blocks
              </button>
            </div>
          </div>

          {selected ? (
            <div className="stack-md">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <div>
                  <div className="row-wrap">
                    <span className="mono" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                      Stream #{selected.id}
                    </span>
                    <span className={statusBadgeClass(selected.status)}>{selected.status}</span>
                    <span className="badge badge-neutral">
                      {selected.cancelable ? 'Cancelable' : 'Irrevocable'}
                    </span>
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 600, marginTop: 4 }}>
                    {selected.title}
                  </div>
                  {selected.note && (
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {selected.note}
                    </div>
                  )}
                </div>

                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-emerald btn-sm"
                    onClick={() =>
                      onExecute('ClaimVested', () => {
                        const claimed = realm.claimVested(buildCtx(0), selected.id);
                        return `Claimed ${claimed.toLocaleString()} ugnot from Stream #${selected.id} to recipient`;
                      })
                    }
                  >
                    <ArrowDownToLine size={15} strokeWidth={1.5} />
                    Claim vested ({selected.claimableUgnot.toLocaleString()} ugnot)
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() =>
                      onExecute('CancelStream', () => {
                        const res = realm.cancelStream(buildCtx(0), selected.id);
                        return `Stream #${selected.id} canceled: recipient=${res.toRecipient.toLocaleString()} ugnot, sender refund=${res.toSender.toLocaleString()} ugnot`;
                      })
                    }
                  >
                    <Ban size={15} strokeWidth={1.5} />
                    Cancel stream
                  </button>
                </div>
              </div>

              <div className="form-grid-3">
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    backgroundColor: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="stat-label">Deposited / Locked</div>
                  <div className="mono" style={{ fontSize: 14, fontWeight: 600 }}>
                    {selected.depositUgnot.toLocaleString()} /{' '}
                    {selected.lockedUgnot.toLocaleString()} ugnot
                  </div>
                </div>
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    backgroundColor: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="stat-label">Claimed / Refunded</div>
                  <div className="mono" style={{ fontSize: 14, fontWeight: 600 }}>
                    {selected.claimedUgnot.toLocaleString()} /{' '}
                    {selected.refundedUgnot.toLocaleString()} ugnot
                  </div>
                </div>
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    backgroundColor: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="stat-label">Schedule window</div>
                  <div className="mono" style={{ fontSize: 13, fontWeight: 500 }}>
                    #{selected.startHeight} · cliff #{selected.cliffHeight} · #{selected.endHeight}
                  </div>
                </div>
              </div>

              <VestingCurveChart
                realm={realm}
                stream={selected}
                currentHeight={realm.blockHeight}
              />
            </div>
          ) : (
            <p className="panel-subtitle">No streams created yet.</p>
          )}
        </div>
      </div>

      <div className="stack-md">
        <div className="panel">
          <div className="panel-header" style={{ marginBottom: 12 }}>
            <div>
              <h2 className="panel-title">Active &amp; settled streams</h2>
              <p className="panel-subtitle">{streams.length} streams indexed</p>
            </div>
          </div>
          <div className="stack-sm">
            {streams.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`stream-item ${selected?.id === s.id ? 'selected' : ''}`}
                onClick={() => onSelectStream(s.id)}
              >
                <div className="row-wrap" style={{ justifyContent: 'space-between', width: '100%' }}>
                  <span style={{ fontWeight: 600, fontSize: 13 }}>
                    #{s.id} {s.title}
                  </span>
                  <span className={statusBadgeClass(s.status)}>{s.status}</span>
                </div>
                <div
                  className="row-wrap"
                  style={{ justifyContent: 'space-between', width: '100%', fontSize: 12, color: 'var(--text-secondary)' }}
                >
                  <span className="mono">{s.recipient.slice(0, 10)}...{s.recipient.slice(-4)}</span>
                  <span className="mono">
                    {s.claimableUgnot.toLocaleString()} claimable / {s.depositUgnot.toLocaleString()} ugnot
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <form className="panel stack-sm" onSubmit={handleCreateStream}>
          <div className="panel-header" style={{ marginBottom: 8 }}>
            <div>
              <h2 className="panel-title">Lock new vesting stream</h2>
              <p className="panel-subtitle">Calls CreateStream with exact -send ugnot</p>
            </div>
          </div>

          <div>
            <label htmlFor="stream-title" className="field-label">
              Stream title
            </label>
            <input
              id="stream-title"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="stream-recipient" className="field-label">
              Recipient g1 address
            </label>
            <input
              id="stream-recipient"
              className="input mono"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              required
            />
          </div>

          <div className="form-grid-2">
            <div>
              <label htmlFor="stream-deposit" className="field-label">
                Deposit (ugnot)
              </label>
              <input
                id="stream-deposit"
                className="input mono"
                type="number"
                min={1}
                value={depositUgnot}
                onChange={(e) => setDepositUgnot(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="stream-note" className="field-label">
                Schedule note
              </label>
              <input
                id="stream-note"
                className="input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid-3">
            <div>
              <label htmlFor="stream-start-offset" className="field-label">
                Start (+blocks)
              </label>
              <input
                id="stream-start-offset"
                className="input mono"
                type="number"
                min={0}
                value={startOffset}
                onChange={(e) => setStartOffset(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="stream-cliff-offset" className="field-label">
                Cliff (+blocks)
              </label>
              <input
                id="stream-cliff-offset"
                className="input mono"
                type="number"
                min={0}
                value={cliffOffset}
                onChange={(e) => setCliffOffset(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="stream-duration" className="field-label">
                Duration (blocks)
              </label>
              <input
                id="stream-duration"
                className="input mono"
                type="number"
                min={1}
                value={durationBlocks}
                onChange={(e) => setDurationBlocks(e.target.value)}
              />
            </div>
          </div>

          <label className="row-wrap" style={{ fontSize: 13, color: 'var(--text-secondary)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={cancelable}
              onChange={(e) => setCancelable(e.target.checked)}
            />
            Allow sender pro-rata cancel (unclaimed vested goes to recipient)
          </label>

          <button type="submit" className="btn btn-primary" style={{ marginTop: 4 }}>
            <Plus size={16} strokeWidth={1.5} />
            Create &amp; lock stream
          </button>
        </form>
      </div>
    </div>
  );
}
