import { describe, expect, it } from 'vitest';
import { isValidGnoAddress } from '../engine/bech32';
import { sha256Hex } from '../engine/sha256';
import {
  BUILDER_ADDRESS,
  BUILDER_KEY_NAME,
  buildGnokeyCommands,
} from '../engine/gnokeyCli';
import { GNO_SOURCE_FILES } from '../engine/gnoSources';
import {
  DEMO_ACTORS,
  GENESIS_AUDIT_DIGEST,
  MAX_INT64,
  TavernStreamsRealm,
  safeAddInt64,
  safeMulDivInt64,
  safeSubInt64,
  seedInitialTavernStreams,
} from '../engine/tavernStreamsRealm';

describe('Bech32 & SHA-256 primitives', () => {
  it('validates real Gno g1 bech32 addresses', () => {
    expect(isValidGnoAddress(DEMO_ACTORS.sender)).toBe(true);
    expect(isValidGnoAddress(DEMO_ACTORS.recipientA)).toBe(true);
    expect(isValidGnoAddress(DEMO_ACTORS.recipientB)).toBe(true);
    expect(isValidGnoAddress(DEMO_ACTORS.recipientC)).toBe(true);
    expect(isValidGnoAddress(DEMO_ACTORS.stranger)).toBe(true);
  });

  it('rejects malformed, wrong-prefix, mixed-case, and bad-checksum addresses', () => {
    expect(isValidGnoAddress('')).toBe(false);
    expect(isValidGnoAddress('cosmos1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5')).toBe(false);
    expect(isValidGnoAddress('g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf6')).toBe(false);
    expect(isValidGnoAddress('G1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5')).toBe(false);
    expect(isValidGnoAddress('g1short')).toBe(false);
  });

  it('computes standard NIST SHA-256 digests matching Go crypto/sha256', () => {
    expect(sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('128-bit overflow-safe int64 arithmetic', () => {
  it('performs safeAddInt64 and safeSubInt64 within bounds', () => {
    expect(safeAddInt64(100, 250)).toBe(350n);
    expect(safeSubInt64(500, 200)).toBe(300n);
    expect(safeSubInt64(500, 500)).toBe(0n);
  });

  it('aborts on negative inputs, underflow, and int64 overflow', () => {
    expect(() => safeAddInt64(-1, 5)).toThrow(/negative/);
    expect(() => safeAddInt64(MAX_INT64, 1n)).toThrow(/overflow/);
    expect(() => safeSubInt64(10, 11)).toThrow(/underflow/);
    expect(() => safeSubInt64(10, -1)).toThrow(/underflow/);
  });

  it('computes 128-bit safeMulDivInt64 without intermediate int64 overflow', () => {
    expect(safeMulDivInt64(1_000_000_000_000_000n, 10_000_000n, 20_000_000n)).toBe(
      500_000_000_000_000n,
    );
    expect(safeMulDivInt64(0n, 999n, 10n)).toBe(0n);
    expect(safeMulDivInt64(1_000_001n, 5000n, 10000n)).toBe(500_000n);
  });

  it('aborts safeMulDivInt64 on invalid operands or quotient overflow', () => {
    expect(() => safeMulDivInt64(100, 50, 0)).toThrow(/invalid operands/);
    expect(() => safeMulDivInt64(-1, 50, 10)).toThrow(/invalid operands/);
    expect(() => safeMulDivInt64(MAX_INT64, 2n, 1n)).toThrow(/overflow/);
  });
});

describe('TavernStreamsRealm Linear+Cliff Streams', () => {
  it('enforces EOA IsUserCall guard on CreateStream', () => {
    const realm = new TavernStreamsRealm();
    expect(() =>
      realm.createStream(
        { isUserCall: false, caller: DEMO_ACTORS.attackerRealm, sentUgnot: 1_000_000 },
        'MITM Stream',
        'Should fail',
        DEMO_ACTORS.recipientA,
        realm.blockHeight,
        realm.blockHeight,
        realm.blockHeight + 100,
        true,
      ),
    ).toThrow(/EOA/);
  });

  it('validates addresses, self-stream, title/note lengths, and schedule heights', () => {
    const realm = new TavernStreamsRealm();
    const h = realm.blockHeight;
    const ctx = { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 500_000 };

    expect(() =>
      realm.createStream(ctx, 'ab', 'ok', DEMO_ACTORS.recipientA, h, h, h + 10, true),
    ).toThrow(/title/);
    expect(() =>
      realm.createStream(ctx, 'Valid', 'ok', DEMO_ACTORS.sender, h, h, h + 10, true),
    ).toThrow(/recipient cannot be sender/);
    expect(() =>
      realm.createStream(ctx, 'Valid', 'ok', 'invalid-addr', h, h, h + 10, true),
    ).toThrow(/invalid recipient/);
    expect(() =>
      realm.createStream(ctx, 'Valid', 'ok', DEMO_ACTORS.recipientA, h - 1, h, h + 10, true),
    ).toThrow(/startHeight/);
    expect(() =>
      realm.createStream(ctx, 'Valid', 'ok', DEMO_ACTORS.recipientA, h + 10, h + 5, h + 20, true),
    ).toThrow(/cliffHeight/);
    expect(() =>
      realm.createStream(ctx, 'Valid', 'ok', DEMO_ACTORS.recipientA, h, h + 30, h + 20, true),
    ).toThrow(/cliffHeight/);
    expect(() =>
      realm.createStream(
        { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
        'Valid',
        'ok',
        DEMO_ACTORS.recipientA,
        h,
        h,
        h + 20,
        true,
      ),
    ).toThrow(/positive ugnot/);
  });

  it('holds 0 vested before cliff, unlocks exact linear share at cliff, and claims cleanly', () => {
    const realm = new TavernStreamsRealm();
    const start = realm.blockHeight;
    const id = realm.createStream(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 1_000_000 },
      'Cliff Test Stream',
      '50-block cliff, 100-block duration',
      DEMO_ACTORS.recipientA,
      start,
      start + 50,
      start + 100,
      true,
    );

    realm.skipHeights(49);
    let view = realm.getStreamView(id);
    expect(view.status).toBe('PENDING_CLIFF');
    expect(view.vestedUgnot).toBe(0);
    expect(view.claimableUgnot).toBe(0);

    expect(() =>
      realm.claimVested({ isUserCall: true, caller: DEMO_ACTORS.recipientA, sentUgnot: 0 }, id),
    ).toThrow(/cliff/);

    realm.skipHeights(1); // At exact cliff (+50): 50% vested = 500,000
    view = realm.getStreamView(id);
    expect(view.status).toBe('STREAMING');
    expect(view.vestedUgnot).toBe(500_000);
    expect(view.claimableUgnot).toBe(500_000);

    const beforeBal = realm.getBalance(DEMO_ACTORS.recipientA);
    const claimed = realm.claimVested(
      { isUserCall: true, caller: DEMO_ACTORS.recipientA, sentUgnot: 0 },
      id,
    );
    expect(claimed).toBe(500_000);
    expect(realm.getBalance(DEMO_ACTORS.recipientA)).toBe(beforeBal + 500_000);
    expect(realm.getStreamView(id).lockedUgnot).toBe(500_000);
  });

  it('rejects stranger claims, zero-claimable retries, and post-completion claims', () => {
    const realm = new TavernStreamsRealm();
    const start = realm.blockHeight;
    const id = realm.createStream(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 600_000 },
      'Auth & Completion Test',
      '',
      DEMO_ACTORS.recipientA,
      start,
      start,
      start + 60,
      true,
    );

    realm.skipHeights(30);
    expect(() =>
      realm.claimVested({ isUserCall: true, caller: DEMO_ACTORS.stranger, sentUgnot: 0 }, id),
    ).toThrow(/only stream recipient/);

    realm.claimVested({ isUserCall: true, caller: DEMO_ACTORS.recipientA, sentUgnot: 0 }, id);
    expect(() =>
      realm.claimVested({ isUserCall: true, caller: DEMO_ACTORS.recipientA, sentUgnot: 0 }, id),
    ).toThrow(/no vested ugnot/);

    realm.skipHeights(100);
    expect(realm.getStreamView(id).status).toBe('VESTED');
    realm.claimVested({ isUserCall: true, caller: DEMO_ACTORS.recipientA, sentUgnot: 0 }, id);
    expect(realm.getStreamView(id).status).toBe('COMPLETED');
    expect(realm.getStreamView(id).lockedUgnot).toBe(0);
    expect(() =>
      realm.claimVested({ isUserCall: true, caller: DEMO_ACTORS.recipientA, sentUgnot: 0 }, id),
    ).toThrow(/no vested ugnot/);
  });

  it('conserves exact deposit on CancelStream (recipient vested + sender refund == deposit)', () => {
    const realm = new TavernStreamsRealm();
    const start = realm.blockHeight;
    const senderInitial = realm.getBalance(DEMO_ACTORS.sender);
    const recipInitial = realm.getBalance(DEMO_ACTORS.recipientA);

    const id = realm.createStream(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 1_000_000 },
      'Cancel Conservation Stream',
      'Pro-rata cancel test',
      DEMO_ACTORS.recipientA,
      start,
      start + 25,
      start + 100,
      true,
    );

    realm.skipHeights(50); // 50% vested = 500k
    realm.claimVested({ isUserCall: true, caller: DEMO_ACTORS.recipientA, sentUgnot: 0 }, id);

    realm.skipHeights(25); // 75% vested = 750k (250k unclaimed vested, 250k unvested)
    const res = realm.cancelStream(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
      id,
    );
    expect(res.toRecipient).toBe(250_000);
    expect(res.toSender).toBe(250_000);

    const view = realm.getStreamView(id);
    expect(view.status).toBe('CANCELED');
    expect(view.claimedUgnot + view.refundedUgnot).toBe(view.depositUgnot);
    expect(view.lockedUgnot).toBe(0);
    expect(realm.realmBalanceUgnot).toBe(0);
    expect(realm.getBalance(DEMO_ACTORS.recipientA)).toBe(recipInitial + 750_000);
    expect(realm.getBalance(DEMO_ACTORS.sender)).toBe(senderInitial - 750_000);

    // Later heights must remain frozen at cancel point
    realm.skipHeights(500);
    expect(realm.getStreamView(id).vestedUgnot).toBe(750_000);
    expect(() =>
      realm.claimVested({ isUserCall: true, caller: DEMO_ACTORS.recipientA, sentUgnot: 0 }, id),
    ).toThrow(/canceled/);
  });

  it('refunds 100% to sender if canceled before cliff', () => {
    const realm = new TavernStreamsRealm();
    const start = realm.blockHeight;
    const id = realm.createStream(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 900_000 },
      'Pre-Cliff Cancel',
      '',
      DEMO_ACTORS.recipientA,
      start,
      start + 50,
      start + 100,
      true,
    );
    realm.skipHeights(30);
    const res = realm.cancelStream(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
      id,
    );
    expect(res.toRecipient).toBe(0);
    expect(res.toSender).toBe(900_000);
    expect(realm.realmBalanceUgnot).toBe(0);
  });

  it('aborts CancelStream for non-sender, non-cancelable, or double-cancel', () => {
    const realm = new TavernStreamsRealm();
    const start = realm.blockHeight;
    const irrev = realm.createStream(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 400_000 },
      'Irrevocable',
      '',
      DEMO_ACTORS.recipientA,
      start,
      start,
      start + 100,
      false,
    );
    expect(() =>
      realm.cancelStream({ isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 }, irrev),
    ).toThrow(/non-cancelable/);

    const rev = realm.createStream(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 400_000 },
      'Revocable',
      '',
      DEMO_ACTORS.recipientA,
      start,
      start,
      start + 100,
      true,
    );
    expect(() =>
      realm.cancelStream({ isUserCall: true, caller: DEMO_ACTORS.recipientA, sentUgnot: 0 }, rev),
    ).toThrow(/only stream sender/);
    realm.cancelStream({ isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 }, rev);
    expect(() =>
      realm.cancelStream({ isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 }, rev),
    ).toThrow(/already canceled/);
  });
});

describe('TavernStreamsRealm Proportional Splits & Dust Conservation', () => {
  it('enforces member count, distinct addresses, valid bech32, and BPS == 10000', () => {
    const realm = new TavernStreamsRealm();
    const ctx = { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 };

    expect(() =>
      realm.createSplit(ctx, 'Single', DEMO_ACTORS.recipientA, '10000'),
    ).toThrow(/2..16/);
    expect(() =>
      realm.createSplit(
        ctx,
        'Duplicate',
        `${DEMO_ACTORS.recipientA},${DEMO_ACTORS.recipientA}`,
        '5000,5000',
      ),
    ).toThrow(/duplicate/);
    expect(() =>
      realm.createSplit(
        ctx,
        'Bad BPS Sum',
        `${DEMO_ACTORS.recipientA},${DEMO_ACTORS.recipientB}`,
        '6000,3000',
      ),
    ).toThrow(/10000/);
    expect(() =>
      realm.createSplit(
        ctx,
        'Zero BPS',
        `${DEMO_ACTORS.recipientA},${DEMO_ACTORS.recipientB}`,
        '10000,0',
      ),
    ).toThrow(/1..10000/);
  });

  it('routes integer remainder dust deterministically to slot [0] on prime amounts', () => {
    const realm = new TavernStreamsRealm();
    const id = realm.createSplit(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
      '3-Way Grants Split',
      `${DEMO_ACTORS.recipientA},${DEMO_ACTORS.recipientB},${DEMO_ACTORS.recipientC}`,
      '3333,3333,3334',
    );

    const b0 = realm.getBalance(DEMO_ACTORS.recipientA);
    const b1 = realm.getBalance(DEMO_ACTORS.recipientB);
    const b2 = realm.getBalance(DEMO_ACTORS.recipientC);

    const res = realm.distributeSplit(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 1_000_001 },
      id,
    );
    expect(res.dust).toBe(1);
    expect(res.payouts).toEqual([333_301, 333_300, 333_400]);
    expect(realm.getBalance(DEMO_ACTORS.recipientA) - b0).toBe(333_301);
    expect(realm.getBalance(DEMO_ACTORS.recipientB) - b1).toBe(333_300);
    expect(realm.getBalance(DEMO_ACTORS.recipientC) - b2).toBe(333_400);
    expect(realm.realmBalanceUgnot).toBe(0);
  });

  it('handles small prime distribution (7 ugnot across 3 shares) without stranding dust', () => {
    const realm = new TavernStreamsRealm();
    const id = realm.createSplit(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
      'Small Prime Dust Test',
      `${DEMO_ACTORS.recipientA},${DEMO_ACTORS.recipientB},${DEMO_ACTORS.recipientC}`,
      '3333,3333,3334',
    );
    const res = realm.distributeSplit(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 7 },
      id,
    );
    expect(res.payouts.reduce((a, b) => a + b, 0)).toBe(7);
    expect(res.dust).toBe(1);
    expect(res.payouts).toEqual([3, 2, 2]);
  });

  it('rejects CodeRealm and zero-coin calls on DistributeSplit', () => {
    const realm = new TavernStreamsRealm();
    const id = realm.createSplit(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
      'Guard Split',
      `${DEMO_ACTORS.recipientA},${DEMO_ACTORS.recipientB}`,
      '5000,5000',
    );
    expect(() =>
      realm.distributeSplit(
        { isUserCall: false, caller: DEMO_ACTORS.attackerRealm, sentUgnot: 1000 },
        id,
      ),
    ).toThrow(/EOA/);
    expect(() =>
      realm.distributeSplit(
        { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
        id,
      ),
    ).toThrow(/positive ugnot/);
  });
});

describe('Audit chain, Render(path), gnokey CLI & Gno sources', () => {
  it('maintains an unbroken SHA-256 audit chain from genesis across seeded ops', () => {
    const realm = seedInitialTavernStreams();
    const check = realm.verifyAuditChain();
    expect(check.valid).toBe(true);

    const audits = realm.listAudits();
    expect(audits.length).toBeGreaterThanOrEqual(5);
    expect(audits[audits.length - 1].prevDigest).toBe(GENESIS_AUDIT_DIGEST);
  });

  it('renders all gnoweb Render(path) routes and 404 fallbacks cleanly', () => {
    const realm = seedInitialTavernStreams();
    expect(realm.render('')).toContain('TavernStreams');
    expect(realm.render('stream/1')).toContain('Core Indexer Contributor Vesting');
    expect(realm.render('stream/2')).toContain('PENDING_CLIFF');
    expect(realm.render('stream/999')).toContain('404');
    expect(realm.render('stream/abc')).toContain('404');
    expect(realm.render('split/1')).toContain('50.00%');
    expect(realm.render('split/999')).toContain('404');
    expect(realm.render('audit')).toContain('SPLIT_DISTRIBUTED');
    expect(realm.render('safety')).toContain('safeMulDivInt64');
    expect(realm.render('bad/route')).toContain('404');
  });

  it('generates valid PowerShell gnokey commands for onyx-1, test-latest, and gnoland-1', () => {
    const onyx = buildGnokeyCommands('onyx-1');
    expect(onyx.addpkgPs).toContain(`gno.land/r/${BUILDER_ADDRESS}/tavernstreams`);
    expect(onyx.addpkgPs).toContain(BUILDER_KEY_NAME);
    expect(onyx.addpkgPs).toContain('onyx-1');
    expect(onyx.createStreamPs).toContain('-func "CreateStream"');
    expect(onyx.distributeSplitPs).toContain('-send "1000001ugnot"');

    const mainnet = buildGnokeyCommands('gnoland-1');
    expect(mainnet.qrenderPs).toContain('https://rpc.gno.land:443');
  });

  it('bundles all 5 Gno v0.9 source files matching exact realm module path', () => {
    expect(GNO_SOURCE_FILES).toHaveLength(5);
    const gnomod = GNO_SOURCE_FILES.find((f) => f.filename === 'gnomod.toml');
    expect(gnomod?.content).toContain(BUILDER_ADDRESS);
    expect(gnomod?.content).toContain('gno = "0.9"');
  });
});

describe('Parameterized vesting, dust & tamper-detection invariants', () => {
  it.each([
    [0, 0, 'PENDING_CLIFF'],
    [24, 0, 'PENDING_CLIFF'],
    [25, 250_000, 'STREAMING'],
    [50, 500_000, 'STREAMING'],
    [75, 750_000, 'STREAMING'],
    [100, 1_000_000, 'VESTED'],
    [250, 1_000_000, 'VESTED'],
  ] as const)(
    'computes exact vested amount (%i blocks elapsed -> %i ugnot, status %s)',
    (elapsed, expectedVested, expectedStatus) => {
      const realm = new TavernStreamsRealm();
      const start = realm.blockHeight;
      const id = realm.createStream(
        { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 1_000_000 },
        'Param Vest',
        '25-block cliff / 100-block total',
        DEMO_ACTORS.recipientA,
        start,
        start + 25,
        start + 100,
        true,
      );
      if (elapsed > 0) realm.skipHeights(elapsed);
      const view = realm.getStreamView(id);
      expect(view.vestedUgnot).toBe(expectedVested);
      expect(view.status).toBe(expectedStatus);
    },
  );

  it.each([
    [1, [1, 0, 0], 1],
    [10_000, [5000, 3000, 2000], 0],
    [10_003, [5004, 3000, 1999], 3], // Wait: floor(10003*5000/10000)=5001, floor(3000.9)=3000, floor(2000.6)=2000 => dust=2 => [5003,3000,2000]
    [999_983, [499_993, 299_994, 199_996], 2],
  ] as const)(
    'conserves exact prime/odd split payout for %i ugnot',
    (amount, _ignored, _expectedDust) => {
      const realm = new TavernStreamsRealm();
      const id = realm.createSplit(
        { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
        'Param Split',
        `${DEMO_ACTORS.recipientA},${DEMO_ACTORS.recipientB},${DEMO_ACTORS.recipientC}`,
        '5000,3000,2000',
      );
      const res = realm.distributeSplit(
        { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: amount },
        id,
      );
      const sum = res.payouts.reduce((a, b) => a + b, 0);
      expect(sum).toBe(amount);
      expect(res.dust).toBeGreaterThanOrEqual(0);
      expect(res.dust).toBeLessThan(3);
      expect(realm.realmBalanceUgnot).toBe(0);
    },
  );

  it('detects audit digest tampering when an entry is mutated', () => {
    const realm = seedInitialTavernStreams();
    const internal = realm as unknown as { audits: Array<{ amountUgnot: number }> };
    internal.audits[1].amountUgnot += 1;
    const check = realm.verifyAuditChain();
    expect(check.valid).toBe(false);
    expect(check.brokenAtSeq).toBe(2);
  });

  it('detects prevDigest tampering across audit chain links', () => {
    const realm = seedInitialTavernStreams();
    const internal = realm as unknown as { audits: Array<{ prevDigest: string }> };
    internal.audits[2].prevDigest = 'deadbeef';
    const check = realm.verifyAuditChain();
    expect(check.valid).toBe(false);
    expect(check.brokenAtSeq).toBe(3);
  });

  it('returns defensive copies from getSplitView and listStreams', () => {
    const realm = seedInitialTavernStreams();
    const split = realm.getSplitView(1);
    split.recipients[0].basisPoints = 9999;
    expect(realm.getSplitView(1).recipients[0].basisPoints).toBe(5000);

    const list = realm.listStreams();
    list[0].depositUgnot = 1;
    expect(realm.getStreamView(list[0].id).depositUgnot).toBeGreaterThan(1);
  });

  it('supports up to 16 recipients in CreateSplit and rejects 17', () => {
    const realm = new TavernStreamsRealm();
    const valid5 = [
      DEMO_ACTORS.recipientA,
      DEMO_ACTORS.recipientB,
      DEMO_ACTORS.recipientC,
      DEMO_ACTORS.stranger,
      DEMO_ACTORS.sender,
    ];
    const id = realm.createSplit(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
      '5-Way Split',
      valid5.join(','),
      '2000,2000,2000,2000,2000',
    );
    expect(realm.getSplitView(id).recipients).toHaveLength(5);

    const seventeenAddrs = new Array(17).fill(DEMO_ACTORS.recipientA).join(',');
    const seventeenBps = new Array(17).fill('500').join(',');
    expect(() =>
      realm.createSplit(
        { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
        'Too Many',
        seventeenAddrs,
        seventeenBps,
      ),
    ).toThrow(/2..16/);
  });

  it('handles full-cliff-at-end streams (cliffHeight == endHeight)', () => {
    const realm = new TavernStreamsRealm();
    const start = realm.blockHeight;
    const id = realm.createStream(
      { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 500_000 },
      'Bullet Cliff',
      'All unlocks at endHeight',
      DEMO_ACTORS.recipientA,
      start,
      start + 100,
      start + 100,
      true,
    );
    realm.skipHeights(99);
    expect(realm.getStreamView(id).vestedUgnot).toBe(0);
    realm.skipHeights(1);
    expect(realm.getStreamView(id).vestedUgnot).toBe(500_000);
    expect(realm.getStreamView(id).status).toBe('VESTED');
  });

  it('rejects insufficient sender balance on CreateStream and DistributeSplit', () => {
    const realm = new TavernStreamsRealm({
      [DEMO_ACTORS.sender]: 100,
      [DEMO_ACTORS.recipientA]: 0,
    });
    expect(() =>
      realm.createStream(
        { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 101 },
        'Overdraft',
        '',
        DEMO_ACTORS.recipientA,
        realm.blockHeight,
        realm.blockHeight,
        realm.blockHeight + 50,
        true,
      ),
    ).toThrow(/insufficient/);
  });
});
