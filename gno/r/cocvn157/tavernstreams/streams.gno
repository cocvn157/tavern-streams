package tavernstreams

import (
	"chain"
	"chain/banker"
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/seqid/v0"
	"gno.land/p/nt/ufmt/v0"
)

const genesisAuditDigest = "0000000000000000000000000000000000000000000000000000000000000000"

var (
	streamsByID                *avl.Tree // key: padUint64Key(id) -> *Stream
	splitsByID                 *avl.Tree // key: padUint64Key(id) -> *Split
	auditsBySeq                *avl.Tree // key: padUint64Key(seq) -> *AuditEntry
	nextStreamSeq              seqid.ID
	nextSplitSeq               seqid.ID
	nextAuditSeq               seqid.ID
	latestAuditDigest          string
	totalStreamDepositedUgnot  int64
	totalStreamLockedUgnot     int64
	totalStreamClaimedUgnot    int64
	totalStreamRefundedUgnot   int64
	totalSplitDistributedUgnot int64
)

func init() {
	streamsByID = avl.NewTree()
	splitsByID = avl.NewTree()
	auditsBySeq = avl.NewTree()
	latestAuditDigest = genesisAuditDigest
}

// CreateStream locks sent ugnot into a linear block-height vesting stream with an optional cliff.
// Must be invoked directly by an EOA (maketx call) with positive ugnot attached.
func CreateStream(
	cur realm,
	title string,
	note string,
	recipientStr string,
	startHeight int64,
	cliffHeight int64,
	endHeight int64,
	cancelable bool,
) uint64 {
	require(cur.Previous().IsUserCall(), "CreateStream must be called directly by an EOA (maketx call)")
	sender := cur.Previous().Address()
	require(sender.IsValid(), "invalid sender address")

	cleanTitle := strings.TrimSpace(title)
	cleanNote := strings.TrimSpace(note)
	require(len(cleanTitle) >= 3 && len(cleanTitle) <= MaxTitleLen, "title must be 3..96 chars")
	require(len(cleanNote) <= MaxNoteLen, "note must be <= 280 chars")

	recipient := address(strings.TrimSpace(recipientStr))
	require(recipient.IsValid(), "invalid recipient address")
	require(recipient != sender, "recipient cannot be sender")

	curHeight := runtime.ChainHeight()
	require(startHeight >= curHeight, "startHeight must be >= current chain height")
	require(cliffHeight >= startHeight, "cliffHeight must be >= startHeight")
	require(endHeight > startHeight, "endHeight must exceed startHeight")
	require(cliffHeight <= endHeight, "cliffHeight must be <= endHeight")

	sent := unsafe.OriginSend()
	deposit := sent.AmountOf(DenomUgnot)
	require(deposit > 0, "CreateStream requires positive ugnot deposit")

	streamID := uint64(nextStreamSeq.Next())
	stream := &Stream{
		ID:           streamID,
		Title:        cleanTitle,
		Note:         cleanNote,
		Sender:       sender,
		Recipient:    recipient,
		DepositUgnot: deposit,
		StartHeight:  startHeight,
		CliffHeight:  cliffHeight,
		EndHeight:    endHeight,
		Cancelable:   cancelable,
		CreatedAtBlk: curHeight,
	}

	streamsByID.Set(padUint64Key(streamID), stream)
	totalStreamDepositedUgnot = safeAddInt64(totalStreamDepositedUgnot, deposit)
	totalStreamLockedUgnot = safeAddInt64(totalStreamLockedUgnot, deposit)

	appendAudit("STREAM_CREATED", "STREAM", streamID, sender, deposit, cleanTitle)
	chain.Emit(
		"StreamCreated",
		"stream_id", strconv.FormatUint(streamID, 10),
		"sender", sender.String(),
		"recipient", recipient.String(),
		"deposit_ugnot", strconv.FormatInt(deposit, 10),
		"cliff_height", strconv.FormatInt(cliffHeight, 10),
		"end_height", strconv.FormatInt(endHeight, 10),
	)
	return streamID
}

// ClaimVested transfers all currently vested, unclaimed ugnot for streamID to the recipient.
func ClaimVested(cur realm, streamID uint64) int64 {
	require(cur.Previous().IsUserCall(), "ClaimVested must be called directly by an EOA")
	caller := cur.Previous().Address()
	s := mustGetStream(streamID)

	require(!s.Canceled, "cannot claim from canceled stream")
	require(caller == s.Recipient, "only stream recipient can claim vested funds")

	curHeight := runtime.ChainHeight()
	require(curHeight >= s.CliffHeight, "stream cliff height not yet reached")

	claimable := s.claimableAt(curHeight)
	require(claimable > 0, "no vested ugnot currently claimable")
	require(claimable <= s.lockedRemaining(), "claimable exceeds locked balance")

	// Checks-Effects-Interactions: update accounting before sending coins.
	s.ClaimedUgnot = safeAddInt64(s.ClaimedUgnot, claimable)
	totalStreamClaimedUgnot = safeAddInt64(totalStreamClaimedUgnot, claimable)
	totalStreamLockedUgnot = safeSubInt64(totalStreamLockedUgnot, claimable)

	appendAudit("STREAM_CLAIMED", "STREAM", streamID, caller, claimable, s.Title)

	realmAddr := cur.Address()
	banker_ := banker.NewBanker(banker.BankerTypeRealmSend, cur)
	require(banker_.GetCoin(realmAddr, DenomUgnot) >= claimable, "realm treasury deficit")
	banker_.SendCoins(realmAddr, s.Recipient, chain.NewCoins(chain.NewCoin(DenomUgnot, claimable)))

	chain.Emit(
		"StreamClaimed",
		"stream_id", strconv.FormatUint(streamID, 10),
		"recipient", s.Recipient.String(),
		"amount_ugnot", strconv.FormatInt(claimable, 10),
	)
	return claimable
}

// CancelStream stops a cancelable stream at the current block height, settling any
// unclaimed vested balance to Recipient and refunding the unvested remainder to Sender.
// Conserves: recipientPayout + senderRefund + previouslyClaimed == DepositUgnot.
func CancelStream(cur realm, streamID uint64) (int64, int64) {
	require(cur.Previous().IsUserCall(), "CancelStream must be called directly by an EOA")
	caller := cur.Previous().Address()
	s := mustGetStream(streamID)

	require(caller == s.Sender, "only stream sender can cancel stream")
	require(s.Cancelable, "stream is non-cancelable")
	require(!s.Canceled, "stream already canceled")
	require(s.lockedRemaining() > 0, "stream already fully settled")

	curHeight := runtime.ChainHeight()
	vested := s.vestedAt(curHeight)
	if vested < s.ClaimedUgnot {
		vested = s.ClaimedUgnot
	}
	toRecipient := safeSubInt64(vested, s.ClaimedUgnot)
	toSender := safeSubInt64(s.DepositUgnot, vested)
	totalSettled := safeAddInt64(toRecipient, toSender)
	require(totalSettled == s.lockedRemaining(), "cancel conservation invariant failed")

	// Checks-Effects-Interactions: commit state updates before transfers.
	s.ClaimedUgnot = safeAddInt64(s.ClaimedUgnot, toRecipient)
	s.RefundedUgnot = safeAddInt64(s.RefundedUgnot, toSender)
	s.Canceled = true
	s.CanceledAtBlk = curHeight

	totalStreamClaimedUgnot = safeAddInt64(totalStreamClaimedUgnot, toRecipient)
	totalStreamRefundedUgnot = safeAddInt64(totalStreamRefundedUgnot, toSender)
	totalStreamLockedUgnot = safeSubInt64(totalStreamLockedUgnot, totalSettled)

	appendAudit(
		"STREAM_CANCELED",
		"STREAM",
		streamID,
		caller,
		toSender,
		ufmt.Sprintf("recipient=%d refund=%d", toRecipient, toSender),
	)

	realmAddr := cur.Address()
	banker_ := banker.NewBanker(banker.BankerTypeRealmSend, cur)
	require(banker_.GetCoin(realmAddr, DenomUgnot) >= totalSettled, "realm treasury deficit")

	if toRecipient > 0 {
		banker_.SendCoins(realmAddr, s.Recipient, chain.NewCoins(chain.NewCoin(DenomUgnot, toRecipient)))
	}
	if toSender > 0 {
		banker_.SendCoins(realmAddr, s.Sender, chain.NewCoins(chain.NewCoin(DenomUgnot, toSender)))
	}

	chain.Emit(
		"StreamCanceled",
		"stream_id", strconv.FormatUint(streamID, 10),
		"sender", s.Sender.String(),
		"recipient_ugnot", strconv.FormatInt(toRecipient, 10),
		"refund_ugnot", strconv.FormatInt(toSender, 10),
	)
	return toRecipient, toSender
}

// CreateSplit registers an immutable proportional treasury split whose basis points sum strictly to 10000.
func CreateSplit(cur realm, title string, recipientsCSV string, bpsCSV string) uint64 {
	require(cur.Previous().IsUserCall(), "CreateSplit must be called directly by an EOA")
	creator := cur.Previous().Address()
	require(creator.IsValid(), "invalid creator address")

	cleanTitle := strings.TrimSpace(title)
	require(len(cleanTitle) >= 3 && len(cleanTitle) <= MaxTitleLen, "title must be 3..96 chars")

	rawAddrs := strings.Split(recipientsCSV, ",")
	rawBps := strings.Split(bpsCSV, ",")
	require(len(rawAddrs) >= MinSplitMembers && len(rawAddrs) <= MaxSplitMembers, "split must have 2..16 recipients")
	require(len(rawAddrs) == len(rawBps), "recipients and bps lengths must match")

	seen := make(map[string]bool)
	recipients := make([]SplitRecipient, len(rawAddrs))
	var sumBps int64
	for i := 0; i < len(rawAddrs); i++ {
		addr := address(strings.TrimSpace(rawAddrs[i]))
		require(addr.IsValid(), "invalid recipient address in split")
		addrStr := addr.String()
		require(!seen[addrStr], "duplicate recipient address in split")
		seen[addrStr] = true

		bps, err := strconv.ParseInt(strings.TrimSpace(rawBps[i]), 10, 64)
		require(err == nil && bps > 0 && bps <= BpsDenominator, "each recipient bps must be 1..10000")
		sumBps = safeAddInt64(sumBps, bps)

		recipients[i] = SplitRecipient{
			Address:     addr,
			BasisPoints: bps,
		}
	}
	require(sumBps == BpsDenominator, "split basis points must sum strictly to 10000")

	splitID := uint64(nextSplitSeq.Next())
	sp := &Split{
		ID:           splitID,
		Title:        cleanTitle,
		Creator:      creator,
		Recipients:   recipients,
		CreatedAtBlk: runtime.ChainHeight(),
	}

	splitsByID.Set(padUint64Key(splitID), sp)
	appendAudit("SPLIT_CREATED", "SPLIT", splitID, creator, 0, cleanTitle)
	chain.Emit(
		"SplitCreated",
		"split_id", strconv.FormatUint(splitID, 10),
		"creator", creator.String(),
		"recipients", strconv.Itoa(len(recipients)),
	)
	return splitID
}

// DistributeSplit distributes attached ugnot across split recipients by basis points.
// Any integer division remainder dust is deterministically assigned to primary recipient [0]
// so zero ugnot is ever stranded in the realm.
func DistributeSplit(cur realm, splitID uint64) int64 {
	require(cur.Previous().IsUserCall(), "DistributeSplit must be called directly by an EOA")
	caller := cur.Previous().Address()
	sp := mustGetSplit(splitID)

	sent := unsafe.OriginSend()
	amount := sent.AmountOf(DenomUgnot)
	require(amount > 0, "DistributeSplit requires positive ugnot sent")

	payouts := make([]int64, len(sp.Recipients))
	var allocated int64
	for i := 0; i < len(sp.Recipients); i++ {
		share := safeMulDivInt64(amount, sp.Recipients[i].BasisPoints, BpsDenominator)
		payouts[i] = share
		allocated = safeAddInt64(allocated, share)
	}
	dust := safeSubInt64(amount, allocated)
	payouts[0] = safeAddInt64(payouts[0], dust)

	// Verify exact conservation prior to effects/interactions
	var totalCheck int64
	for i := 0; i < len(payouts); i++ {
		totalCheck = safeAddInt64(totalCheck, payouts[i])
	}
	require(totalCheck == amount, "split payout conservation invariant failed")

	// Checks-Effects-Interactions: update accounting before coin transfers
	for i := 0; i < len(sp.Recipients); i++ {
		sp.Recipients[i].TotalReceivedUgnot = safeAddInt64(sp.Recipients[i].TotalReceivedUgnot, payouts[i])
	}
	sp.TotalDistributedUgnot = safeAddInt64(sp.TotalDistributedUgnot, amount)
	sp.DistributionCount++
	totalSplitDistributedUgnot = safeAddInt64(totalSplitDistributedUgnot, amount)

	appendAudit(
		"SPLIT_DISTRIBUTED",
		"SPLIT",
		splitID,
		caller,
		amount,
		ufmt.Sprintf("%s (dust=%d)", sp.Title, dust),
	)

	realmAddr := cur.Address()
	banker_ := banker.NewBanker(banker.BankerTypeRealmSend, cur)
	require(banker_.GetCoin(realmAddr, DenomUgnot) >= amount, "realm treasury deficit")

	for i := 0; i < len(sp.Recipients); i++ {
		if payouts[i] > 0 {
			banker_.SendCoins(realmAddr, sp.Recipients[i].Address, chain.NewCoins(chain.NewCoin(DenomUgnot, payouts[i])))
		}
	}

	chain.Emit(
		"SplitDistributed",
		"split_id", strconv.FormatUint(splitID, 10),
		"sender", caller.String(),
		"amount_ugnot", strconv.FormatInt(amount, 10),
		"dust_ugnot", strconv.FormatInt(dust, 10),
	)
	return amount
}

// GetRealmStats returns a defensive value-copied snapshot of realm accounting.
func GetRealmStats() RealmStats {
	return RealmStats{
		ChainID:                    runtime.ChainID(),
		BlockHeight:                runtime.ChainHeight(),
		StreamCount:                streamsByID.Size(),
		SplitCount:                 splitsByID.Size(),
		AuditCount:                 auditsBySeq.Size(),
		TotalStreamDepositedUgnot:  totalStreamDepositedUgnot,
		TotalStreamLockedUgnot:     totalStreamLockedUgnot,
		TotalStreamClaimedUgnot:    totalStreamClaimedUgnot,
		TotalStreamRefundedUgnot:   totalStreamRefundedUgnot,
		TotalSplitDistributedUgnot: totalSplitDistributedUgnot,
		LatestAuditDigest:          latestAuditDigest,
	}
}

// GetStreamView returns a defensive value copy of a stream at current chain height.
func GetStreamView(streamID uint64) StreamView {
	return mustGetStream(streamID).toView(runtime.ChainHeight())
}

// GetSplitView returns a defensive value copy of a treasury split.
func GetSplitView(splitID uint64) SplitView {
	return mustGetSplit(splitID).toView()
}

// GetStreamSummary returns a deterministic single-line summary for CLI queries.
func GetStreamSummary(streamID uint64) string {
	v := GetStreamView(streamID)
	return ufmt.Sprintf(
		"Stream #%d | %s | status=%s | deposit=%dugnot | vested=%dugnot | claimed=%dugnot | claimable=%dugnot | locked=%dugnot",
		v.ID,
		v.Title,
		string(v.Status),
		v.DepositUgnot,
		v.VestedUgnot,
		v.ClaimedUgnot,
		v.ClaimableUgnot,
		v.LockedUgnot,
	)
}

func mustGetStream(streamID uint64) *Stream {
	s, ok := streamsByID.Get(padUint64Key(streamID)).(*Stream)
	require(ok && s != nil, "stream not found")
	return s
}

func mustGetSplit(splitID uint64) *Split {
	sp, ok := splitsByID.Get(padUint64Key(splitID)).(*Split)
	require(ok && sp != nil, "split not found")
	return sp
}

func appendAudit(action string, entityType string, entityID uint64, actor address, amountUgnot int64, note string) {
	seq := uint64(nextAuditSeq.Next())
	height := runtime.ChainHeight()
	prev := latestAuditDigest

	payload := ufmt.Sprintf(
		"%s|%d|%d|%s|%s|%d|%s|%d|%s",
		prev,
		seq,
		height,
		action,
		entityType,
		entityID,
		actor.String(),
		amountUgnot,
		note,
	)
	sum := sha256.Sum256([]byte(payload))
	digest := hex.EncodeToString(sum[:])

	entry := &AuditEntry{
		Seq:         seq,
		Height:      height,
		Action:      action,
		EntityType:  entityType,
		EntityID:    entityID,
		Actor:       actor,
		AmountUgnot: amountUgnot,
		Note:        note,
		PrevDigest:  prev,
		Digest:      digest,
	}
	auditsBySeq.Set(padUint64Key(seq), entry)
	latestAuditDigest = digest
}
