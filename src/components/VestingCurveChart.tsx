import { useEffect, useState } from 'react';
import { StreamRecord, TavernStreamsRealm } from '../engine/tavernStreamsRealm';

interface VestingCurveChartProps {
  realm: TavernStreamsRealm;
  stream: StreamRecord;
  currentHeight: number;
}

export function VestingCurveChart({
  realm,
  stream,
  currentHeight,
}: VestingCurveChartProps) {
  const minH = stream.startHeight;
  const maxH = stream.endHeight + Math.max(20, Math.round((stream.endHeight - stream.startHeight) * 0.1));
  const [scrubHeight, setScrubHeight] = useState<number>(currentHeight);

  useEffect(() => {
    setScrubHeight(Math.min(Math.max(currentHeight, minH), maxH));
  }, [currentHeight, stream.id, minH, maxH]);

  const width = 640;
  const height = 220;
  const padL = 72;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const toX = (blk: number) => {
    const ratio = (blk - minH) / Math.max(1, maxH - minH);
    return padL + Math.min(1, Math.max(0, ratio)) * plotW;
  };
  const toY = (ugnot: number) => {
    const ratio = ugnot / Math.max(1, stream.depositUgnot);
    return padT + plotH - Math.min(1, Math.max(0, ratio)) * plotH;
  };

  // Build exact linear+cliff polyline points
  const startX = toX(stream.startHeight);
  const cliffX = toX(stream.cliffHeight);
  const endX = toX(stream.endHeight);
  const maxX = toX(maxH);

  const cliffVested = realm.computeVestedAt(
    { ...stream, canceled: false },
    stream.cliffHeight,
  );
  const y0 = toY(0);
  const yCliff = toY(cliffVested);
  const yFull = toY(stream.depositUgnot);

  const curvePoints =
    stream.cliffHeight > stream.startHeight
      ? `${startX},${y0} ${cliffX},${y0} ${cliffX},${yCliff} ${endX},${yFull} ${maxX},${yFull}`
      : `${startX},${y0} ${endX},${yFull} ${maxX},${yFull}`;

  // Area polygon up to scrubHeight
  const previewVested = realm.computeVestedAt(stream, scrubHeight);
  const scrubX = toX(scrubHeight);
  const scrubY = toY(previewVested);

  let areaPoints = `${startX},${y0}`;
  if (scrubHeight < stream.cliffHeight) {
    areaPoints += ` ${scrubX},${y0}`;
  } else {
    if (stream.cliffHeight > stream.startHeight) {
      areaPoints += ` ${cliffX},${y0} ${cliffX},${yCliff}`;
    }
    if (scrubHeight >= stream.endHeight) {
      areaPoints += ` ${endX},${yFull} ${scrubX},${yFull} ${scrubX},${y0}`;
    } else {
      areaPoints += ` ${scrubX},${scrubY} ${scrubX},${y0}`;
    }
  }

  const claimedY = toY(stream.claimedUgnot);
  const previewClaimable = Math.max(0, previewVested - stream.claimedUgnot);
  const previewRefund = Math.max(0, stream.depositUgnot - previewVested);

  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="stack-sm">
      <div
        style={{
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 12,
          backgroundColor: 'var(--surface)',
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          role="img"
          aria-label={`Vesting curve for stream ${stream.id}`}
          style={{ display: 'block', height: 'auto' }}
        >
          {yTicks.map((frac) => {
            const val = Math.round(stream.depositUgnot * frac);
            const y = toY(val);
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                  fill="#64748B"
                >
                  {val >= 1_000_000
                    ? `${(val / 1_000_000).toFixed(2)}M`
                    : val >= 1000
                      ? `${Math.round(val / 1000)}k`
                      : `${val}`}
                </text>
              </g>
            );
          })}

          {/* Claimed floor shading */}
          {stream.claimedUgnot > 0 && (
            <rect
              x={padL}
              y={claimedY}
              width={plotW}
              height={Math.max(0, y0 - claimedY)}
              fill="#1D4ED8"
              fillOpacity="0.08"
            />
          )}

          {/* Vested area under curve up to scrubber */}
          <polygon points={areaPoints} fill="#059669" fillOpacity="0.16" />

          {/* Cliff marker */}
          <line
            x1={cliffX}
            y1={padT}
            x2={cliffX}
            y2={y0}
            stroke="#B45309"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <text
            x={cliffX + 4}
            y={padT + 11}
            fontSize="10"
            fontFamily="IBM Plex Mono, monospace"
            fill="#B45309"
          >
            Cliff #{stream.cliffHeight}
          </text>

          {/* End marker */}
          <line
            x1={endX}
            y1={padT}
            x2={endX}
            y2={y0}
            stroke="#94A3B8"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {/* Main schedule curve */}
          <polyline
            fill="none"
            stroke="#059669"
            strokeWidth="2.5"
            points={curvePoints}
          />

          {/* Current scrubber cursor */}
          <line
            x1={scrubX}
            y1={padT}
            x2={scrubX}
            y2={y0}
            stroke="#0F172A"
            strokeWidth="1.5"
          />
          <circle
            cx={scrubX}
            cy={scrubY}
            r="4.5"
            fill="#0F172A"
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />

          {/* X-axis block labels */}
          <text
            x={startX}
            y={height - 10}
            textAnchor="start"
            fontSize="10"
            fontFamily="IBM Plex Mono, monospace"
            fill="#64748B"
          >
            #{stream.startHeight}
          </text>
          <text
            x={endX}
            y={height - 10}
            textAnchor="middle"
            fontSize="10"
            fontFamily="IBM Plex Mono, monospace"
            fill="#64748B"
          >
            #{stream.endHeight}
          </text>
          <text
            x={scrubX}
            y={height - 10}
            textAnchor="middle"
            fontSize="10"
            fontFamily="IBM Plex Mono, monospace"
            fill="#0F172A"
          >
            #{scrubHeight}
          </text>
        </svg>

        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <label htmlFor="vesting-scrubber" className="field-label" style={{ marginBottom: 0 }}>
              Block-height vesting scrubber (inspect any block #{minH} to #{maxH})
            </label>
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-primary)' }}>
              Preview block #{scrubHeight}
              {scrubHeight === currentHeight ? ' (live)' : ''}
            </span>
          </div>
          <input
            id="vesting-scrubber"
            type="range"
            min={minH}
            max={maxH}
            value={scrubHeight}
            onChange={(e) => setScrubHeight(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#1D4ED8' }}
          />
          <div
            className="form-grid-3"
            style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}
          >
            <div>
              <div className="stat-label">Vested at #{scrubHeight}</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 600 }}>
                {previewVested.toLocaleString()} ugnot
              </div>
            </div>
            <div>
              <div className="stat-label">Recipient on claim / cancel</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 600, color: 'var(--emerald)' }}>
                {previewClaimable.toLocaleString()} ugnot
              </div>
            </div>
            <div>
              <div className="stat-label">Sender refund if canceled</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)' }}>
                {stream.canceled
                  ? `${stream.refundedUgnot.toLocaleString()} ugnot (settled)`
                  : `${previewRefund.toLocaleString()} ugnot`}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
