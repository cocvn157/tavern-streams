export type GnoNetworkKey = 'onyx-1' | 'test-latest' | 'gnoland-1';

export interface GnoNetworkPreset {
  key: GnoNetworkKey;
  label: string;
  chainId: string;
  rpc: string;
  faucetUrl: string;
  pkgPath: string;
}

export const BUILDER_ADDRESS = 'g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4';
export const BUILDER_KEY_NAME = 'tavern-builder';

export const GNO_NETWORK_PRESETS: Record<GnoNetworkKey, GnoNetworkPreset> = {
  'onyx-1': {
    key: 'onyx-1',
    label: 'Onyx Testnet (onyx-1)',
    chainId: 'onyx-1',
    rpc: 'https://rpc.onyx.testnets.gno.land:443',
    faucetUrl: 'https://faucet.gno.land',
    pkgPath: `gno.land/r/${BUILDER_ADDRESS}/tavernstreams`,
  },
  'test-latest': {
    key: 'test-latest',
    label: 'Gno Staging (test12 / latest)',
    chainId: 'test12',
    rpc: 'https://rpc.test12.testnets.gno.land:443',
    faucetUrl: 'https://faucet.gno.land',
    pkgPath: `gno.land/r/${BUILDER_ADDRESS}/tavernstreams`,
  },
  'gnoland-1': {
    key: 'gnoland-1',
    label: 'Gno.land Mainnet (gnoland-1)',
    chainId: 'gnoland-1',
    rpc: 'https://rpc.gno.land:443',
    faucetUrl: 'https://gno.land',
    pkgPath: `gno.land/r/${BUILDER_ADDRESS}/tavernstreams`,
  },
};

export interface GnokeyCommands {
  addpkgPs: string;
  createStreamPs: string;
  claimVestedPs: string;
  cancelStreamPs: string;
  createSplitPs: string;
  distributeSplitPs: string;
  qrenderPs: string;
}

export function buildGnokeyCommands(
  network: GnoNetworkKey,
  keyName = BUILDER_KEY_NAME,
  recipient = 'g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj',
  streamStartHeight = 104260,
  streamCliffHeight = 104310,
  streamEndHeight = 104460,
  depositUgnot = 1000000,
): GnokeyCommands {
  const net = GNO_NETWORK_PRESETS[network];
  const flags = `-gas-fee 100000ugnot -gas-wanted 8000000 -chainid "${net.chainId}" -remote "${net.rpc}"`;

  const addpkgPs = [
    `gnokey maketx addpkg \``,
    `  -pkgpath "${net.pkgPath}" \``,
    `  -pkgdir ".\\gno\\r\\cocvn157\\tavernstreams" \``,
    `  -max-deposit "50000000ugnot" \``,
    `  ${flags} \``,
    `  ${keyName}`,
  ].join('\n');

  const createStreamPs = [
    `gnokey maketx call \``,
    `  -pkgpath "${net.pkgPath}" \``,
    `  -func "CreateStream" \``,
    `  -args "Core Contributor Vesting" \``,
    `  -args "50-block cliff + linear schedule" \``,
    `  -args "${recipient}" \``,
    `  -args "${streamStartHeight}" \``,
    `  -args "${streamCliffHeight}" \``,
    `  -args "${streamEndHeight}" \``,
    `  -args "true" \``,
    `  -send "${depositUgnot}ugnot" \``,
    `  ${flags} \``,
    `  ${keyName}`,
  ].join('\n');

  const claimVestedPs = [
    `gnokey maketx call \``,
    `  -pkgpath "${net.pkgPath}" \``,
    `  -func "ClaimVested" \``,
    `  -args "1" \``,
    `  ${flags} \``,
    `  recipient-key`,
  ].join('\n');

  const cancelStreamPs = [
    `gnokey maketx call \``,
    `  -pkgpath "${net.pkgPath}" \``,
    `  -func "CancelStream" \``,
    `  -args "1" \``,
    `  ${flags} \``,
    `  ${keyName}`,
  ].join('\n');

  const createSplitPs = [
    `gnokey maketx call \``,
    `  -pkgpath "${net.pkgPath}" \``,
    `  -func "CreateSplit" \``,
    `  -args "Tavern Grants Waterfall" \``,
    `  -args "${recipient},g10p5yt46ypn5wey48zqevauwjlyaghh5vtdz7yg,g1ecely4gjy0yl6s9kt409ll330q9hk2lj9ls3ec" \``,
    `  -args "5000,3000,2000" \``,
    `  ${flags} \``,
    `  ${keyName}`,
  ].join('\n');

  const distributeSplitPs = [
    `gnokey maketx call \``,
    `  -pkgpath "${net.pkgPath}" \``,
    `  -func "DistributeSplit" \``,
    `  -args "1" \``,
    `  -send "1000001ugnot" \``,
    `  ${flags} \``,
    `  ${keyName}`,
  ].join('\n');

  const qrenderPs = `gnokey query -remote "${net.rpc}" vm/qrender -data "${net.pkgPath}:"`;

  return {
    addpkgPs,
    createStreamPs,
    claimVestedPs,
    cancelStreamPs,
    createSplitPs,
    distributeSplitPs,
    qrenderPs,
  };
}
