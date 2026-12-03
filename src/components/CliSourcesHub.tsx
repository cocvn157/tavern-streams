import { useState } from 'react';
import { Copy, Check, Download, Terminal, FileCode2 } from 'lucide-react';
import {
  BUILDER_ADDRESS,
  BUILDER_KEY_NAME,
  GNO_NETWORK_PRESETS,
  GnoNetworkKey,
  buildGnokeyCommands,
} from '../engine/gnokeyCli';
import { GNO_SOURCE_FILES } from '../engine/gnoSources';
import { TavernStreamsRealm } from '../engine/tavernStreamsRealm';

interface CliSourcesHubProps {
  realm: TavernStreamsRealm;
}

export function CliSourcesHub({ realm }: CliSourcesHubProps) {
  const [network, setNetwork] = useState<GnoNetworkKey>('onyx-1');
  const [selectedFile, setSelectedFile] = useState<string>(GNO_SOURCE_FILES[1].filename);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const cmds = buildGnokeyCommands(network);
  const netInfo = GNO_NETWORK_PRESETS[network];
  const activeSource =
    GNO_SOURCE_FILES.find((f) => f.filename === selectedFile) ?? GNO_SOURCE_FILES[0];

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard fallback ignored in headless tests
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
  };

  const handleDownloadAuditProof = () => {
    const payload = {
      realm: netInfo.pkgPath,
      chainId: netInfo.chainId,
      stats: realm.getRealmStats(),
      chainIntegrity: realm.verifyAuditChain(),
      streams: realm.listStreams(),
      splits: realm.listSplits(),
      audits: realm.listAudits(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tavern-streams-audit-proof-${netInfo.chainId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const commandBlocks = [
    { id: 'addpkg', label: '1. Deploy realm package (maketx addpkg)', cmd: cmds.addpkgPs },
    { id: 'createStream', label: '2. Lock linear+cliff stream (CreateStream)', cmd: cmds.createStreamPs },
    { id: 'claimVested', label: '3. Recipient claims vested ugnot (ClaimVested)', cmd: cmds.claimVestedPs },
    { id: 'cancelStream', label: '4. Pro-rata cancel & refund (CancelStream)', cmd: cmds.cancelStreamPs },
    { id: 'createSplit', label: '5. Register 10000 BPS split (CreateSplit)', cmd: cmds.createSplitPs },
    { id: 'distSplit', label: '6. Distribute 1000001 ugnot with dust slot [0]', cmd: cmds.distributeSplitPs },
    { id: 'qrender', label: '7. Query gnoweb Render() state (vm/qrender)', cmd: cmds.qrenderPs },
  ];

  return (
    <div className="two-col-asymmetric">
      <div className="panel stack-md">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">PowerShell gnokey deploy &amp; call generator</h2>
            <p className="panel-subtitle">
              Pre-configured for key <code className="mono">{BUILDER_KEY_NAME}</code> (
              <span className="mono">{BUILDER_ADDRESS}</span>)
            </p>
          </div>
          <div className="row-wrap">
            <select
              aria-label="Select Gno network"
              className="select"
              style={{ width: 'auto' }}
              value={network}
              onChange={(e) => setNetwork(e.target.value as GnoNetworkKey)}
            >
              {Object.values(GNO_NETWORK_PRESETS).map((preset) => (
                <option key={preset.key} value={preset.key}>
                  {preset.label}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm" onClick={handleDownloadAuditProof}>
              <Download size={14} strokeWidth={1.5} />
              Export audit proof JSON
            </button>
          </div>
        </div>

        <div className="stack-sm">
          {commandBlocks.map((item) => (
            <div
              key={item.id}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: 12,
                backgroundColor: 'var(--surface-subtle)',
              }}
            >
              <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <span className="row-wrap" style={{ fontSize: 12, fontWeight: 500 }}>
                  <Terminal size={14} strokeWidth={1.5} />
                  {item.label}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleCopy(item.id, item.cmd)}
                >
                  {copiedId === item.id ? (
                    <Check size={13} strokeWidth={1.5} />
                  ) : (
                    <Copy size={13} strokeWidth={1.5} />
                  )}
                  {copiedId === item.id ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="code-block">{item.cmd}</pre>
            </div>
          ))}
        </div>
      </div>

      <div className="panel stack-md">
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">Idiomatic Gno v0.9 realm sources</h2>
            <p className="panel-subtitle">{activeSource.role}</p>
          </div>
        </div>

        <div className="row-wrap">
          {GNO_SOURCE_FILES.map((file) => (
            <button
              key={file.filename}
              type="button"
              className={`btn btn-sm ${selectedFile === file.filename ? 'btn-primary' : ''}`}
              onClick={() => setSelectedFile(file.filename)}
            >
              <FileCode2 size={14} strokeWidth={1.5} />
              <span className="mono">{file.filename}</span>
            </button>
          ))}
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-muted)' }} className="mono">
          {activeSource.path}
        </div>
        <pre className="code-block" style={{ maxHeight: 540 }}>
          {activeSource.content}
        </pre>
      </div>
    </div>
  );
}
