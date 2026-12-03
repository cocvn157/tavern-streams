import { isValidGnoAddress } from './bech32';
import { sha256Hex } from './sha256';

export const DENOM_UGNOT = 'ugnot';
export const BPS_DENOMINATOR = 10000;
export const MIN_SPLIT_MEMBERS = 2;
export const MAX_SPLIT_MEMBERS = 16;
export const MAX_TITLE_LEN = 96;
export const MAX_NOTE_LEN = 280;
export const MAX_INT64 = 9223372036854775807n;
export const GENESIS_AUDIT_DIGEST =
  '0000000000000000000000000000000000000000000000000000000000000000';

export type StreamStatus =
  | 'PENDING_CLIFF'
  | 'STREAMING'
  | 'VESTED'
  | 'COMPLETED'
  | 'CANCELED';

export interface StreamRecord {
  id: number;
  title: string;
  note: string;
  sender: string;
  recipient: string;
  depositUgnot: number;
  claimedUgnot: number;
  refundedUgnot: number;
  startHeight: number;
  cliffHeight: number;
  endHeight: number;
  cancelable: boolean;
  canceled: boolean;
  canceledAtBlk: number;
  createdAtBlk: number;
}

export interface StreamView extends StreamRecord {
  status: StreamStatus;
  vestedUgnot: number;
  claimableUgnot: number;
  lockedUgnot: number;
}

export interface SplitRecipient {
  address: string;
  basisPoints: number;
  totalReceivedUgnot: number;
}

export interface SplitRecord {
  id: number;
  title: string;
  creator: string;
  recipients: SplitRecipient[];
  totalDistributedUgnot: number;
  distributionCount: number;
  createdAtBlk: number;
}

export interface AuditEntry {
  seq: number;
  height: number;
  action: string;
  entityType: 'STREAM' | 'SPLIT';
  entityID: number;
  actor: string;
  amountUgnot: number;
  note: string;
  prevDigest: string;
  digest: string;
}

export interface RealmStats {
  chainId: string;
  blockHeight: number;
  streamCount: number;
  splitCount: number;
  auditCount: number;
  totalStreamDepositedUgnot: number;
  totalStreamLockedUgnot: number;
  totalStreamClaimedUgnot: number;
  totalStreamRefundedUgnot: number;
  totalSplitDistributedUgnot: number;
  latestAuditDigest: string;
}

export interface CallContext {
  isUserCall: boolean;
  caller: string;
  sentUgnot: number;
  realmPkgPath?: string;
}

export const DEMO_ACTORS = {
  sender: 'g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4',
  recipientA: 'g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj',
  recipientB: 'g10p5yt46ypn5wey48zqevauwjlyaghh5vtdz7yg',
  recipientC: 'g1ecely4gjy0yl6s9kt409ll330q9hk2lj9ls3ec',
  stranger: 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5',
  attackerRealm: 'gno.land/r/evil/drain',
};

function requireCond(cond: boolean, msg: string): void {
  if (!cond) {
    throw new Error(msg);
  }
}

export function safeAddInt64(a: bigint | number, b: bigint | number): bigint {
  const ba = typeof a === 'bigint' ? a : BigInt(Math.trunc(a));
  const bb = typeof b === 'bigint' ? b : BigInt(Math.trunc(b));
  if (ba < 0n || bb < 0n) {
    throw new Error('negative ugnot amount not permitted');
  }
  if (ba > MAX_INT64 - bb) {
    throw new Error('int64 overflow in ugnot accounting');
  }
  return ba + bb;
}

export function safeSubInt64(a: bigint | number, b: bigint | number): bigint {
  const ba = typeof a === 'bigint' ? a : BigInt(Math.trunc(a));
  const bb = typeof b === 'bigint' ? b : BigInt(Math.trunc(b));
  if (bb < 0n || ba < bb) {
    throw new Error('int64 underflow in ugnot accounting');
  }
  return ba - bb;
}

export function safeMulDivInt64(
  a: bigint | number,
  b: bigint | number,
  denom: bigint | number,
): bigint {
  const ba = typeof a === 'bigint' ? a : BigInt(Math.trunc(a));
  const bb = typeof b === 'bigint' ? b : BigInt(Math.trunc(b));
  const bd = typeof denom === 'bigint' ? denom : BigInt(Math.trunc(denom));
  if (ba < 0n || bb < 0n || bd <= 0n) {
    throw new Error('invalid operands in safeMulDivInt64');
  }
  if (ba === 0n || bb === 0n) {
    return 0n;
  }
  const q = (ba * bb) / bd;
  if (q > MAX_INT64) {
    throw new Error('int64 overflow in safeMulDivInt64 result');
  }
  return q;
}

function shortDigest(d: string): string {
  if (d.length <= 16) return d;
  return `${d.slice(0, 10)}...${d.slice(-6)}`;
}

function shortAddr(a: string): string {
  if (a.length <= 14) return a;
  return `${a.slice(0, 8)}...${a.slice(-4)}`;
}

export class TavernStreamsRealm {
  public chainId = 'onyx-1';
  public blockHeight = 104250;
  public realmBalanceUgnot = 0;
  public balances: Map<string, number> = new Map();

  private streams: Map<number, StreamRecord> = new Map();
  private splits: Map<number, SplitRecord> = new Map();
  private audits: AuditEntry[] = [];
  private nextStreamId = 1;
  private nextSplitId = 1;
  private nextAuditSeq = 1;
  private latestAuditDigest = GENESIS_AUDIT_DIGEST;

  private totalStreamDepositedUgnot = 0;
  private totalStreamLockedUgnot = 0;
  private totalStreamClaimedUgnot = 0;
  private totalStreamRefundedUgnot = 0;
  private totalSplitDistributedUgnot = 0;

  constructor(initialBalances?: Record<string, number>) {
    const defaults: Record<string, number> = initialBalances ?? {
      [DEMO_ACTORS.sender]: 25_000_000,
      [DEMO_ACTORS.recipientA]: 1_200_000,
      [DEMO_ACTORS.recipientB]: 800_000,
      [DEMO_ACTORS.recipientC]: 600_000,
      [DEMO_ACTORS.stranger]: 2_000_000,
    };
    for (const [addr, bal] of Object.entries(defaults)) {
      this.balances.set(addr, bal);
    }
  }

  public getBalance(addr: string): number {
    return this.balances.get(addr) ?? 0;
  }

  public skipHeights(delta: number): number {
    requireCond(Number.isInteger(delta) && delta >= 0, 'delta must be non-negative integer');
    this.blockHeight += delta;
    return this.blockHeight;
  }

  public createStream(
    ctx: CallContext,
    title: string,
    note: string,
    recipientStr: string,
    startHeight: number,
    cliffHeight: number,
    endHeight: number,
    cancelable: boolean,
  ): number {
    requireCond(
      ctx.isUserCall,
      'CreateStream must be called directly by an EOA (maketx call)',
    );
    const sender = ctx.caller.trim();
    requireCond(isValidGnoAddress(sender), 'invalid sender address');

    const cleanTitle = title.trim();
    const cleanNote = note.trim();
    requireCond(
      cleanTitle.length >= 3 && cleanTitle.length <= MAX_TITLE_LEN,
      'title must be 3..96 chars',
    );
    requireCond(cleanNote.length <= MAX_NOTE_LEN, 'note must be <= 280 chars');

    const recipient = recipientStr.trim();
    requireCond(isValidGnoAddress(recipient), 'invalid recipient address');
    requireCond(recipient !== sender, 'recipient cannot be sender');

    const curHeight = this.blockHeight;
    requireCond(startHeight >= curHeight, 'startHeight must be >= current chain height');
    requireCond(cliffHeight >= startHeight, 'cliffHeight must be >= startHeight');
    requireCond(endHeight > startHeight, 'endHeight must exceed startHeight');
    requireCond(cliffHeight <= endHeight, 'cliffHeight must be <= endHeight');

    const deposit = Math.trunc(ctx.sentUgnot);
    requireCond(deposit > 0, 'CreateStream requires positive ugnot deposit');
    requireCond(this.getBalance(sender) >= deposit, 'insufficient sender ugnot balance');

    // Debit sender -> credit realm escrow
    this.balances.set(sender, this.getBalance(sender) - deposit);
    this.realmBalanceUgnot += deposit;

    const streamID = this.nextStreamId++;
    const stream: StreamRecord = {
      id: streamID,
      title: cleanTitle,
      note: cleanNote,
      sender,
      recipient,
      depositUgnot: deposit,
      claimedUgnot: 0,
      refundedUgnot: 0,
      startHeight,
      cliffHeight,
      endHeight,
      cancelable,
      canceled: false,
      canceledAtBlk: 0,
      createdAtBlk: curHeight,
    };

    this.streams.set(streamID, stream);
    this.totalStreamDepositedUgnot = Number(
      safeAddInt64(this.totalStreamDepositedUgnot, deposit),
    );
    this.totalStreamLockedUgnot = Number(
      safeAddInt64(this.totalStreamLockedUgnot, deposit),
    );

    this.appendAudit('STREAM_CREATED', 'STREAM', streamID, sender, deposit, cleanTitle);
    return streamID;
  }

  public claimVested(ctx: CallContext, streamID: number): number {
    requireCond(ctx.isUserCall, 'ClaimVested must be called directly by an EOA');
    const caller = ctx.caller.trim();
    const s = this.mustGetStream(streamID);

    requireCond(!s.canceled, 'cannot claim from canceled stream');
    requireCond(caller === s.recipient, 'only stream recipient can claim vested funds');

    const curHeight = this.blockHeight;
    requireCond(curHeight >= s.cliffHeight, 'stream cliff height not yet reached');

    const claimable = this.computeClaimableAt(s, curHeight);
    requireCond(claimable > 0, 'no vested ugnot currently claimable');
    requireCond(
      claimable <= this.computeLockedRemaining(s),
      'claimable exceeds locked balance',
    );
    requireCond(this.realmBalanceUgnot >= claimable, 'realm treasury deficit');

    s.claimedUgnot = Number(safeAddInt64(s.claimedUgnot, claimable));
    this.totalStreamClaimedUgnot = Number(
      safeAddInt64(this.totalStreamClaimedUgnot, claimable),
    );
    this.totalStreamLockedUgnot = Number(
      safeSubInt64(this.totalStreamLockedUgnot, claimable),
    );

    this.appendAudit('STREAM_CLAIMED', 'STREAM', streamID, caller, claimable, s.title);

    this.realmBalanceUgnot -= claimable;
    this.balances.set(s.recipient, this.getBalance(s.recipient) + claimable);

    return claimable;
  }

  public cancelStream(
    ctx: CallContext,
    streamID: number,
  ): { toRecipient: number; toSender: number } {
    requireCond(ctx.isUserCall, 'CancelStream must be called directly by an EOA');
    const caller = ctx.caller.trim();
    const s = this.mustGetStream(streamID);

    requireCond(caller === s.sender, 'only stream sender can cancel stream');
    requireCond(s.cancelable, 'stream is non-cancelable');
    requireCond(!s.canceled, 'stream already canceled');
    const locked = this.computeLockedRemaining(s);
    requireCond(locked > 0, 'stream already fully settled');

    const curHeight = this.blockHeight;
    let vested = this.computeVestedAt(s, curHeight);
    if (vested < s.claimedUgnot) {
      vested = s.claimedUgnot;
    }
    const toRecipient = Number(safeSubInt64(vested, s.claimedUgnot));
    const toSender = Number(safeSubInt64(s.depositUgnot, vested));
    const totalSettled = Number(safeAddInt64(toRecipient, toSender));
    requireCond(totalSettled === locked, 'cancel conservation invariant failed');
    requireCond(this.realmBalanceUgnot >= totalSettled, 'realm treasury deficit');

    s.claimedUgnot = Number(safeAddInt64(s.claimedUgnot, toRecipient));
    s.refundedUgnot = Number(safeAddInt64(s.refundedUgnot, toSender));
    s.canceled = true;
    s.canceledAtBlk = curHeight;

    this.totalStreamClaimedUgnot = Number(
      safeAddInt64(this.totalStreamClaimedUgnot, toRecipient),
    );
    this.totalStreamRefundedUgnot = Number(
      safeAddInt64(this.totalStreamRefundedUgnot, toSender),
    );
    this.totalStreamLockedUgnot = Number(
      safeSubInt64(this.totalStreamLockedUgnot, totalSettled),
    );

    this.appendAudit(
      'STREAM_CANCELED',
      'STREAM',
      streamID,
      caller,
      toSender,
      `recipient=${toRecipient} refund=${toSender}`,
    );

    if (toRecipient > 0) {
      this.realmBalanceUgnot -= toRecipient;
      this.balances.set(s.recipient, this.getBalance(s.recipient) + toRecipient);
    }
    if (toSender > 0) {
      this.realmBalanceUgnot -= toSender;
      this.balances.set(s.sender, this.getBalance(s.sender) + toSender);
    }

    return { toRecipient, toSender };
  }

  public createSplit(
    ctx: CallContext,
    title: string,
    recipientsCSV: string,
    bpsCSV: string,
  ): number {
    requireCond(ctx.isUserCall, 'CreateSplit must be called directly by an EOA');
    const creator = ctx.caller.trim();
    requireCond(isValidGnoAddress(creator), 'invalid creator address');

    const cleanTitle = title.trim();
    requireCond(
      cleanTitle.length >= 3 && cleanTitle.length <= MAX_TITLE_LEN,
      'title must be 3..96 chars',
    );

    const rawAddrs = recipientsCSV.split(',');
    const rawBps = bpsCSV.split(',');
    requireCond(
      rawAddrs.length >= MIN_SPLIT_MEMBERS && rawAddrs.length <= MAX_SPLIT_MEMBERS,
      'split must have 2..16 recipients',
    );
    requireCond(
      rawAddrs.length === rawBps.length,
      'recipients and bps lengths must match',
    );

    const seen = new Set<string>();
    const recipients: SplitRecipient[] = [];
    let sumBps = 0;

    for (let i = 0; i < rawAddrs.length; i++) {
      const addr = rawAddrs[i].trim();
      requireCond(isValidGnoAddress(addr), 'invalid recipient address in split');
      requireCond(!seen.has(addr), 'duplicate recipient address in split');
      seen.add(addr);

      const bpsStr = rawBps[i].trim();
      requireCond(/^\d+$/.test(bpsStr), 'each recipient bps must be 1..10000');
      const bps = Number.parseInt(bpsStr, 10);
      requireCond(
        Number.isSafeInteger(bps) && bps > 0 && bps <= BPS_DENOMINATOR,
        'each recipient bps must be 1..10000',
      );
      sumBps = Number(safeAddInt64(sumBps, bps));

      recipients.push({
        address: addr,
        basisPoints: bps,
        totalReceivedUgnot: 0,
      });
    }

    requireCond(sumBps === BPS_DENOMINATOR, 'split basis points must sum strictly to 10000');

    const splitID = this.nextSplitId++;
    const split: SplitRecord = {
      id: splitID,
      title: cleanTitle,
      creator,
      recipients,
      totalDistributedUgnot: 0,
      distributionCount: 0,
      createdAtBlk: this.blockHeight,
    };

    this.splits.set(splitID, split);
    this.appendAudit('SPLIT_CREATED', 'SPLIT', splitID, creator, 0, cleanTitle);
    return splitID;
  }

  public distributeSplit(
    ctx: CallContext,
    splitID: number,
  ): { amount: number; dust: number; payouts: number[] } {
    requireCond(ctx.isUserCall, 'DistributeSplit must be called directly by an EOA');
    const caller = ctx.caller.trim();
    const sp = this.mustGetSplit(splitID);

    const amount = Math.trunc(ctx.sentUgnot);
    requireCond(amount > 0, 'DistributeSplit requires positive ugnot sent');
    requireCond(this.getBalance(caller) >= amount, 'insufficient sender ugnot balance');

    const payouts: number[] = [];
    let allocated = 0n;
    for (const r of sp.recipients) {
      const share = safeMulDivInt64(amount, r.basisPoints, BPS_DENOMINATOR);
      payouts.push(Number(share));
      allocated = safeAddInt64(allocated, share);
    }

    const dust = Number(safeSubInt64(amount, allocated));
    payouts[0] = Number(safeAddInt64(payouts[0], dust));

    // Verify exact conservation
    let totalCheck = 0n;
    for (const p of payouts) {
      totalCheck = safeAddInt64(totalCheck, p);
    }
    requireCond(Number(totalCheck) === amount, 'split payout conservation invariant failed');

    // Debit caller -> credit realm -> distribute to recipients
    this.balances.set(caller, this.getBalance(caller) - amount);
    this.realmBalanceUgnot += amount;

    for (let i = 0; i < sp.recipients.length; i++) {
      sp.recipients[i].totalReceivedUgnot = Number(
        safeAddInt64(sp.recipients[i].totalReceivedUgnot, payouts[i]),
      );
    }
    sp.totalDistributedUgnot = Number(safeAddInt64(sp.totalDistributedUgnot, amount));
    sp.distributionCount += 1;
    this.totalSplitDistributedUgnot = Number(
      safeAddInt64(this.totalSplitDistributedUgnot, amount),
    );

    this.appendAudit(
      'SPLIT_DISTRIBUTED',
      'SPLIT',
      splitID,
      caller,
      amount,
      `${sp.title} (dust=${dust})`,
    );

    for (let i = 0; i < sp.recipients.length; i++) {
      if (payouts[i] > 0) {
        this.realmBalanceUgnot -= payouts[i];
        this.balances.set(
          sp.recipients[i].address,
          this.getBalance(sp.recipients[i].address) + payouts[i],
        );
      }
    }

    return { amount, dust, payouts };
  }

  public computeLockedRemaining(s: StreamRecord): number {
    return Number(
      safeSubInt64(s.depositUgnot, safeAddInt64(s.claimedUgnot, s.refundedUgnot)),
    );
  }

  public computeVestedAt(s: StreamRecord, height: number): number {
    let effectiveHeight = height;
    if (s.canceled && s.canceledAtBlk < effectiveHeight) {
      effectiveHeight = s.canceledAtBlk;
    }
    if (effectiveHeight < s.cliffHeight || effectiveHeight <= s.startHeight) {
      return 0;
    }
    if (effectiveHeight >= s.endHeight) {
      return s.depositUgnot;
    }
    const elapsed = effectiveHeight - s.startHeight;
    const duration = s.endHeight - s.startHeight;
    return Number(safeMulDivInt64(s.depositUgnot, elapsed, duration));
  }

  public computeClaimableAt(s: StreamRecord, height: number): number {
    if (s.canceled) return 0;
    const vested = this.computeVestedAt(s, height);
    if (vested <= s.claimedUgnot) return 0;
    return Number(safeSubInt64(vested, s.claimedUgnot));
  }

  public computeStatusAt(s: StreamRecord, height: number): StreamStatus {
    if (s.canceled) return 'CANCELED';
    if (s.claimedUgnot >= s.depositUgnot) return 'COMPLETED';
    if (height < s.cliffHeight) return 'PENDING_CLIFF';
    if (height >= s.endHeight) return 'VESTED';
    return 'STREAMING';
  }

  public getStreamView(streamID: number, atHeight = this.blockHeight): StreamView {
    const s = this.mustGetStream(streamID);
    return {
      ...s,
      status: this.computeStatusAt(s, atHeight),
      vestedUgnot: this.computeVestedAt(s, atHeight),
      claimableUgnot: this.computeClaimableAt(s, atHeight),
      lockedUgnot: this.computeLockedRemaining(s),
    };
  }

  public listStreams(atHeight = this.blockHeight): StreamView[] {
    return Array.from(this.streams.values())
      .sort((a, b) => b.id - a.id)
      .map((s) => ({
        ...s,
        status: this.computeStatusAt(s, atHeight),
        vestedUgnot: this.computeVestedAt(s, atHeight),
        claimableUgnot: this.computeClaimableAt(s, atHeight),
        lockedUgnot: this.computeLockedRemaining(s),
      }));
  }

  public getSplitView(splitID: number): SplitRecord {
    const sp = this.mustGetSplit(splitID);
    return {
      ...sp,
      recipients: sp.recipients.map((r) => ({ ...r })),
    };
  }

  public listSplits(): SplitRecord[] {
    return Array.from(this.splits.values())
      .sort((a, b) => b.id - a.id)
      .map((sp) => ({
        ...sp,
        recipients: sp.recipients.map((r) => ({ ...r })),
      }));
  }

  public listAudits(): AuditEntry[] {
    return [...this.audits].reverse();
  }

  public verifyAuditChain(): { valid: boolean; brokenAtSeq?: number } {
    let expectedPrev = GENESIS_AUDIT_DIGEST;
    for (const entry of this.audits) {
      if (entry.prevDigest !== expectedPrev) {
        return { valid: false, brokenAtSeq: entry.seq };
      }
      const payload = `${entry.prevDigest}|${entry.seq}|${entry.height}|${entry.action}|${entry.entityType}|${entry.entityID}|${entry.actor}|${entry.amountUgnot}|${entry.note}`;
      const computed = sha256Hex(payload);
      if (computed !== entry.digest) {
        return { valid: false, brokenAtSeq: entry.seq };
      }
      expectedPrev = entry.digest;
    }
    return { valid: true };
  }

  public getRealmStats(): RealmStats {
    return {
      chainId: this.chainId,
      blockHeight: this.blockHeight,
      streamCount: this.streams.size,
      splitCount: this.splits.size,
      auditCount: this.audits.length,
      totalStreamDepositedUgnot: this.totalStreamDepositedUgnot,
      totalStreamLockedUgnot: this.totalStreamLockedUgnot,
      totalStreamClaimedUgnot: this.totalStreamClaimedUgnot,
      totalStreamRefundedUgnot: this.totalStreamRefundedUgnot,
      totalSplitDistributedUgnot: this.totalSplitDistributedUgnot,
      latestAuditDigest: this.latestAuditDigest,
    };
  }

  public render(path: string): string {
    const clean = path.trim().replace(/^\/+|\/+$/g, '');
    if (clean === '') return this.renderHome();

    const parts = clean.split('/');
    if (parts.length === 2 && parts[0] === 'stream') {
      const id = Number.parseInt(parts[1], 10);
      if (!/^\d+$/.test(parts[1]) || id <= 0) {
        return '# 404 — Invalid Stream ID\n\nExpected `/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams:stream/<id>`.';
      }
      return this.renderStream(id);
    }
    if (parts.length === 2 && parts[0] === 'split') {
      const id = Number.parseInt(parts[1], 10);
      if (!/^\d+$/.test(parts[1]) || id <= 0) {
        return '# 404 — Invalid Split ID\n\nExpected `/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams:split/<id>`.';
      }
      return this.renderSplit(id);
    }
    if (parts.length === 1 && parts[0] === 'audit') return this.renderAudit();
    if (parts.length === 1 && parts[0] === 'safety') return this.renderSafety();
    return '# 404 — Route Not Found\n\nAvailable routes: `/`, `stream/<id>`, `split/<id>`, `audit`, `safety`.';
  }

  private renderHome(): string {
    const lines: string[] = [
      '# TavernStreams — Treasury Streaming & Split Realm',
      '',
      'Deterministic block-height linear+cliff `ugnot` vesting streams and basis-point treasury splits on Gno.land with 128-bit overflow-safe math, EOA payment guards, and a chained SHA-256 audit ledger.',
      '',
      '| Metric | Value |',
      '|---|---|',
      `| Chain / Height | \`${this.chainId}\` @ \`#${this.blockHeight}\` |`,
      `| Streams / Splits | \`${this.streams.size}\` streams · \`${this.splits.size}\` splits |`,
      `| Stream Deposits | \`${this.totalStreamDepositedUgnot} ugnot\` |`,
      `| Currently Locked in Streams | \`${this.totalStreamLockedUgnot} ugnot\` |`,
      `| Claimed from Streams | \`${this.totalStreamClaimedUgnot} ugnot\` |`,
      `| Refunded on Cancel | \`${this.totalStreamRefundedUgnot} ugnot\` |`,
      `| Distributed via Splits | \`${this.totalSplitDistributedUgnot} ugnot\` |`,
      `| Audit Chain Head | \`${shortDigest(this.latestAuditDigest)}\` |`,
      '',
      '## Navigation',
      '',
      '- [Audit Ledger (:audit)](/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams:audit)',
      '- [Security Invariants (:safety)](/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams:safety)',
      '',
      '## Vesting Streams',
      '',
    ];

    const streams = this.listStreams();
    if (streams.length === 0) {
      lines.push(
        '_No streams created yet. Call `CreateStream` with `-send <deposit>ugnot` to lock a vesting schedule._',
      );
      lines.push('');
    } else {
      lines.push('| ID | Title | Status | Deposit | Claimable | Locked | Schedule | Detail |');
      lines.push('|---|---|---|---|---|---|---|---|');
      for (const v of streams) {
        lines.push(
          `| #${v.id} | ${v.title} | \`${v.status}\` | ${v.depositUgnot} | ${v.claimableUgnot} | ${v.lockedUgnot} | #${v.startHeight} -> #${v.endHeight} (cliff #${v.cliffHeight}) | [View](:stream/${v.id}) |`,
        );
      }
      lines.push('');
    }

    lines.push('## Treasury Splits');
    lines.push('');
    const splits = this.listSplits();
    if (splits.length === 0) {
      lines.push(
        '_No treasury splits registered yet. Call `CreateSplit` with recipients and BPS summing to `10000`._',
      );
      lines.push('');
    } else {
      lines.push('| ID | Title | Members | Total Distributed | Distributions | Detail |');
      lines.push('|---|---|---|---|---|---|');
      for (const sp of splits) {
        lines.push(
          `| #${sp.id} | ${sp.title} | ${sp.recipients.length} | ${sp.totalDistributedUgnot} ugnot | ${sp.distributionCount} | [View](:split/${sp.id}) |`,
        );
      }
      lines.push('');
    }

    lines.push('## Recent Audit Trail');
    lines.push('');
    lines.push(this.renderAuditTable(6));
    return lines.join('\n');
  }

  private renderStream(id: number): string {
    const s = this.streams.get(id);
    if (!s) {
      return `# 404 — Stream #${id} Not Found\n\n[Back to TavernStreams](:)`;
    }
    const v = this.getStreamView(id);
    const lines: string[] = [`# Stream #${v.id} — ${v.title}`, ''];
    if (v.note) {
      lines.push(v.note, '');
    }
    lines.push('| Field | Value |');
    lines.push('|---|---|');
    lines.push(`| Status | \`${v.status}\` |`);
    lines.push(`| Sender | \`${v.sender}\` |`);
    lines.push(`| Recipient | \`${v.recipient}\` |`);
    lines.push(`| Deposit | \`${v.depositUgnot} ugnot\` |`);
    lines.push(`| Vested (at #${this.blockHeight}) | \`${v.vestedUgnot} ugnot\` |`);
    lines.push(`| Claimed | \`${v.claimedUgnot} ugnot\` |`);
    lines.push(`| Claimable Now | \`${v.claimableUgnot} ugnot\` |`);
    lines.push(`| Refunded on Cancel | \`${v.refundedUgnot} ugnot\` |`);
    lines.push(`| Remaining Locked | \`${v.lockedUgnot} ugnot\` |`);
    lines.push(
      `| Schedule Blocks | \`start=#${v.startHeight} · cliff=#${v.cliffHeight} · end=#${v.endHeight}\` |`,
    );
    lines.push(`| Cancelable | \`${v.cancelable}\` |`);
    if (v.canceled) {
      lines.push(`| Canceled At Block | \`#${v.canceledAtBlk}\` |`);
    }
    lines.push('', '[Back to Dashboard](:) · [Audit Ledger](:audit)');
    return lines.join('\n');
  }

  private renderSplit(id: number): string {
    const sp = this.splits.get(id);
    if (!sp) {
      return `# 404 — Split #${id} Not Found\n\n[Back to TavernStreams](:)`;
    }
    const lines: string[] = [
      `# Split #${sp.id} — ${sp.title}`,
      '',
      '| Field | Value |',
      '|---|---|',
      `| Creator | \`${sp.creator}\` |`,
      `| Total Distributed | \`${sp.totalDistributedUgnot} ugnot\` |`,
      `| Distributions | \`${sp.distributionCount}\` |`,
      `| Created At Block | \`#${sp.createdAtBlk}\` |`,
      '',
      '## Proportional Waterfall (BPS Sum = 10000)',
      '',
      '| Slot | Recipient | Basis Points | Share (%) | Total Received (ugnot) |',
      '|---|---|---|---|---|',
    ];
    sp.recipients.forEach((r, i) => {
      const role = i === 0 ? ' (primary/dust)' : '';
      const pct = `${Math.floor(r.basisPoints / 100)}.${String(r.basisPoints % 100).padStart(2, '0')}%`;
      lines.push(
        `| #${i}${role} | \`${r.address}\` | ${r.basisPoints} | ${pct} | ${r.totalReceivedUgnot} |`,
      );
    });
    lines.push('', '[Back to Dashboard](:) · [Audit Ledger](:audit)');
    return lines.join('\n');
  }

  private renderAudit(): string {
    return [
      '# TavernStreams — Tamper-Evident Audit Ledger',
      '',
      `Chain head digest: \`${this.latestAuditDigest}\``,
      '',
      this.renderAuditTable(60),
      '[Back to Dashboard](:)',
    ].join('\n');
  }

  private renderAuditTable(limit: number): string {
    if (this.audits.length === 0) {
      return '_No audit entries recorded._\n';
    }
    const rows = [...this.audits].reverse().slice(0, limit);
    const lines = [
      '| Seq | Block | Action | Entity | Actor | Amount | Digest |',
      '|---|---|---|---|---|---|---|',
    ];
    for (const e of rows) {
      lines.push(
        `| #${e.seq} | ${e.height} | \`${e.action}\` | ${e.entityType} #${e.entityID} | \`${shortAddr(e.actor)}\` | ${e.amountUgnot} | \`${shortDigest(e.digest)}\` |`,
      );
    }
    return lines.join('\n') + '\n';
  }

  private renderSafety(): string {
    return [
      '# TavernStreams — Security Invariants',
      '',
      '1. **EOA Payment Boundary (`IsUserCall()` + `OriginSend()`):** `CreateStream`, `ClaimVested`, `CancelStream`, `CreateSplit`, and `DistributeSplit` reject intermediary code realms and `MsgRun` scripts.',
      '2. **128-Bit Overflow-Safe Linear Vesting (`safeMulDivInt64`):** `deposit * elapsed / duration` uses exact 128-bit unsigned arithmetic so high-deposit `ugnot` streams never overflow `int64`.',
      '3. **Cancel Pro-Rata Conservation:** `CancelStream` freezes vesting at `ChainHeight()`, enforces `toRecipient + toSender == lockedRemaining`, and commits state before `banker.SendCoins`.',
      '4. **Strict BPS=10000 & Zero-Dust Conservation:** Splits reject duplicate addresses, require `sum(BPS) == 10000`, and assign integer division dust deterministically to slot `[0]`.',
      '5. **No Mutable Pointer Leakage:** `GetStreamView`, `GetSplitView`, and `GetRealmStats` return defensive value copies rather than `*avl.Tree` or `*Stream` pointers.',
      '',
      '[Back to Dashboard](:)',
    ].join('\n');
  }

  private mustGetStream(id: number): StreamRecord {
    const s = this.streams.get(id);
    requireCond(Boolean(s), 'stream not found');
    return s!;
  }

  private mustGetSplit(id: number): SplitRecord {
    const sp = this.splits.get(id);
    requireCond(Boolean(sp), 'split not found');
    return sp!;
  }

  private appendAudit(
    action: string,
    entityType: 'STREAM' | 'SPLIT',
    entityID: number,
    actor: string,
    amountUgnot: number,
    note: string,
  ): void {
    const seq = this.nextAuditSeq++;
    const height = this.blockHeight;
    const prev = this.latestAuditDigest;
    const payload = `${prev}|${seq}|${height}|${action}|${entityType}|${entityID}|${actor}|${amountUgnot}|${note}`;
    const digest = sha256Hex(payload);

    this.audits.push({
      seq,
      height,
      action,
      entityType,
      entityID,
      actor,
      amountUgnot,
      note,
      prevDigest: prev,
      digest,
    });
    this.latestAuditDigest = digest;
  }
}

export function seedInitialTavernStreams(): TavernStreamsRealm {
  const realm = new TavernStreamsRealm();

  // Stream #1: Active streaming contributor grant (started at 104200? Let's start at 104250, advance to 104330)
  const s1 = realm.createStream(
    { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 2_400_000 },
    'Core Indexer Contributor Vesting',
    'Linear 200-block treasury grant with 50-block cliff for Onyx indexer delivery',
    DEMO_ACTORS.recipientA,
    104250,
    104300,
    104450,
    true,
  );

  // Stream #2: Pending-cliff irrevocable security audit retainer starting at 104340
  realm.createStream(
    { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 1_500_000 },
    'Security Audit Cliff Retainer',
    'Irrevocable 120-block cliff vesting for realm invariant review',
    DEMO_ACTORS.recipientB,
    104340,
    104400,
    104520,
    false,
  );

  // Treasury Split #1: 50.00% / 30.00% / 20.00%
  const split1 = realm.createSplit(
    { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 0 },
    'Tavern Grants DAO Waterfall',
    `${DEMO_ACTORS.recipientA},${DEMO_ACTORS.recipientB},${DEMO_ACTORS.recipientC}`,
    '5000,3000,2000',
  );

  // Advance chain height to #104330 (past Stream #1 cliff #104300, 80/200 = 40% vested = 960,000 ugnot)
  realm.skipHeights(80);

  // Claim partial 480,000? ClaimVested claims full currently claimable (960,000), then skip +20 blocks so 240,000 is newly claimable!
  realm.claimVested({ isUserCall: true, caller: DEMO_ACTORS.recipientA, sentUgnot: 0 }, s1);
  realm.skipHeights(20); // Now at #104350: Stream #1 is 50% vested (1,200,000), 960,000 claimed, 240,000 claimable!

  // Distribute prime 1,000,001 ugnot through Split #1 (demonstrating +1 dust on slot 0)
  realm.distributeSplit(
    { isUserCall: true, caller: DEMO_ACTORS.sender, sentUgnot: 1_000_001 },
    split1,
  );

  return realm;
}
