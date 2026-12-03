import { useState } from 'react';
import {
  Activity,
  GitBranch,
  FileText,
  ShieldCheck,
  Terminal,
  RotateCcw,
  UserCheck,
  AlertTriangle,
} from 'lucide-react';
import {
  DEMO_ACTORS,
  TavernStreamsRealm,
  seedInitialTavernStreams,
} from './engine/tavernStreamsRealm';
import { StreamsWorkbench } from './components/StreamsWorkbench';
import { SplitsWorkbench } from './components/SplitsWorkbench';
import { RenderExplorer } from './components/RenderExplorer';
import { SafetyLab } from './components/SafetyLab';
import { CliSourcesHub } from './components/CliSourcesHub';

type TabKey = 'streams' | 'splits' | 'render' | 'safety' | 'cli';

const ACTOR_OPTIONS = [
  { id: 'sender', label: 'DAO Sponsor (g1fhl5...wdf4)', address: DEMO_ACTORS.sender, isCodeRealm: false },
  { id: 'recipientA', label: 'Contributor A (g1us84...njlj)', address: DEMO_ACTORS.recipientA, isCodeRealm: false },
  { id: 'recipientB', label: 'Auditor B (g10p5y...z7yg)', address: DEMO_ACTORS.recipientB, isCodeRealm: false },
  { id: 'stranger', label: 'Stranger (g1jg8m...sqf5)', address: DEMO_ACTORS.stranger, isCodeRealm: false },
  { id: 'attacker', label: 'Attacker CodeRealm (r/evil/drain)', address: DEMO_ACTORS.attackerRealm, isCodeRealm: true },
];

export function App() {
  const [realm, setRealm] = useState<TavernStreamsRealm>(() => seedInitialTavernStreams());
  const [version, setVersion] = useState(0);
  const [activeTab, setActiveTab] = useState<TabKey>('streams');
  const [selectedStreamId, setSelectedStreamId] = useState(1);
  const [selectedSplitId, setSelectedSplitId] = useState(1);
  const [actorKey, setActorKey] = useState('sender');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  const actor = ACTOR_OPTIONS.find((a) => a.id === actorKey) ?? ACTOR_OPTIONS[0];
  const stats = realm.getRealmStats();
  const streams = realm.listStreams();
  const splits = realm.listSplits();
  const chainCheck = realm.verifyAuditChain();

  const handleExecute = (label: string, fn: () => string) => {
    try {
      const message = fn();
      setVersion((v) => v + 1);
      setFeedback({ kind: 'success', text: `${label}: ${message}` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: `${label} aborted: ${(err as Error).message}`,
      });
    }
  };

  const handleReset = () => {
    const fresh = seedInitialTavernStreams();
    setRealm(fresh);
    setSelectedStreamId(1);
    setSelectedSplitId(1);
    setVersion((v) => v + 1);
    setFeedback({ kind: 'success', text: 'Sandbox reset to deterministic genesis seed' });
  };

  const tabs: Array<{ key: TabKey; label: string; icon: typeof Activity }> = [
    { key: 'streams', label: 'Streams & Vesting', icon: Activity },
    { key: 'splits', label: 'Treasury Splits', icon: GitBranch },
    { key: 'render', label: 'Render(path)', icon: FileText },
    { key: 'safety', label: 'Safety Lab', icon: ShieldCheck },
    { key: 'cli', label: 'gnokey & Sources', icon: Terminal },
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-group">
            <div className="brand-mark" aria-hidden="true">
              <Activity size={18} strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="brand-title">TavernStreams</h1>
              <p className="brand-subtitle">
                Linear+cliff ugnot vesting &amp; BPS treasury splits for Gno.land
              </p>
            </div>
          </div>

          <div className="topbar-meta">
            <span className="meta-chip">
              <span className="status-dot" />
              <span className="mono">{stats.chainId}</span>
            </span>
            <span className="meta-chip mono" data-testid="block-height-chip">
              Block #{stats.blockHeight.toLocaleString('en-US')}
            </span>
            <span className="meta-chip mono">
              Audit {chainCheck.valid ? 'verified' : 'broken'} ({stats.auditCount})
            </span>
            <button type="button" className="btn btn-sm" onClick={handleReset}>
              <RotateCcw size={14} strokeWidth={1.5} />
              Reset seed
            </button>
          </div>
        </div>
      </header>

      <main className="main-container" data-version={version}>
        <section className="stats-grid" aria-label="Realm accounting summary">
          <div className="stat-card">
            <span className="stat-label">Locked in streams</span>
            <span className="stat-value mono">
              {stats.totalStreamLockedUgnot.toLocaleString()} ugnot
            </span>
            <span className="stat-meta">
              {stats.totalStreamDepositedUgnot.toLocaleString()} total deposited across{' '}
              {stats.streamCount} streams
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-label">Vested &amp; claimed</span>
            <span className="stat-value mono" style={{ color: 'var(--emerald)' }}>
              {stats.totalStreamClaimedUgnot.toLocaleString()} ugnot
            </span>
            <span className="stat-meta">
              {stats.totalStreamRefundedUgnot.toLocaleString()} ugnot refunded on cancel
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-label">Distributed via splits</span>
            <span className="stat-value mono">
              {stats.totalSplitDistributedUgnot.toLocaleString()} ugnot
            </span>
            <span className="stat-meta">
              {stats.splitCount} active 10000 BPS treasury waterfalls
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-label">Active actor balance</span>
            <span className="stat-value mono">
              {actor.isCodeRealm
                ? 'CodeRealm (non-EOA)'
                : `${realm.getBalance(actor.address).toLocaleString()} ugnot`}
            </span>
            <span className="stat-meta mono">
              Head {stats.latestAuditDigest.slice(0, 10)}...{stats.latestAuditDigest.slice(-6)}
            </span>
          </div>
        </section>

        <div className="nav-bar">
          <nav className="tab-list" aria-label="Workbench sections">
            {tabs.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  className={`tab-btn ${activeTab === t.key ? 'active' : ''}`}
                  onClick={() => setActiveTab(t.key)}
                >
                  <Icon size={16} strokeWidth={1.5} />
                  {t.label}
                </button>
              );
            })}
          </nav>

          <div className="row-wrap">
            <span className="row-wrap" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              <UserCheck size={15} strokeWidth={1.5} />
              Signing actor
            </span>
            <select
              aria-label="Signing actor"
              className="select"
              style={{ width: 'auto', minWidth: 230 }}
              value={actorKey}
              onChange={(e) => setActorKey(e.target.value)}
            >
              {ACTOR_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {feedback && (
          <div className={`notice-bar ${feedback.kind}`} role="status">
            <span className="row-wrap">
              {feedback.kind === 'error' ? (
                <AlertTriangle size={16} strokeWidth={1.5} />
              ) : (
                <ShieldCheck size={16} strokeWidth={1.5} />
              )}
              <span>{feedback.text}</span>
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'streams' && (
          <StreamsWorkbench
            realm={realm}
            streams={streams}
            selectedStreamId={selectedStreamId}
            onSelectStream={setSelectedStreamId}
            activeActor={actor.address}
            isCodeRealmActor={actor.isCodeRealm}
            onExecute={handleExecute}
          />
        )}

        {activeTab === 'splits' && (
          <SplitsWorkbench
            realm={realm}
            splits={splits}
            selectedSplitId={selectedSplitId}
            onSelectSplit={setSelectedSplitId}
            activeActor={actor.address}
            isCodeRealmActor={actor.isCodeRealm}
            onExecute={handleExecute}
          />
        )}

        {activeTab === 'render' && <RenderExplorer realm={realm} version={version} />}

        {activeTab === 'safety' && <SafetyLab />}

        {activeTab === 'cli' && <CliSourcesHub realm={realm} />}
      </main>
    </div>
  );
}
