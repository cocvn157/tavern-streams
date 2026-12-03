package tavernstreams

import "strconv"

const (
	DenomUgnot        = "ugnot"
	BpsDenominator    = int64(10000)
	MinSplitMembers   = 2
	MaxSplitMembers   = 16
	MaxTitleLen       = 96
	MaxNoteLen        = 280
	MaxInt64    int64 = 1<<63 - 1
)

type StreamStatus string

const (
	StreamPendingCliff StreamStatus = "PENDING_CLIFF"
	StreamStreaming    StreamStatus = "STREAMING"
	StreamVested       StreamStatus = "VESTED"
	StreamCompleted    StreamStatus = "COMPLETED"
	StreamCanceled     StreamStatus = "CANCELED"
)

type Stream struct {
	ID            uint64
	Title         string
	Note          string
	Sender        address
	Recipient     address
	DepositUgnot  int64
	ClaimedUgnot  int64
	RefundedUgnot int64
	StartHeight   int64
	CliffHeight   int64
	EndHeight     int64
	Cancelable    bool
	Canceled      bool
	CanceledAtBlk int64
	CreatedAtBlk  int64
}

type SplitRecipient struct {
	Address            address
	BasisPoints        int64
	TotalReceivedUgnot int64
}

type Split struct {
	ID                    uint64
	Title                 string
	Creator               address
	Recipients            []SplitRecipient
	TotalDistributedUgnot int64
	DistributionCount     uint64
	CreatedAtBlk          int64
}

type AuditEntry struct {
	Seq         uint64
	Height      int64
	Action      string
	EntityType  string
	EntityID    uint64
	Actor       address
	AmountUgnot int64
	Note        string
	PrevDigest  string
	Digest      string
}

// StreamView is an immutable value-type snapshot returned to callers
// so internal mutable realm pointers are never exposed across boundaries.
type StreamView struct {
	ID             uint64
	Title          string
	Note           string
	Sender         address
	Recipient      address
	Status         StreamStatus
	DepositUgnot   int64
	VestedUgnot    int64
	ClaimedUgnot   int64
	ClaimableUgnot int64
	RefundedUgnot  int64
	LockedUgnot    int64
	StartHeight    int64
	CliffHeight    int64
	EndHeight      int64
	Cancelable     bool
	Canceled       bool
	CanceledAtBlk  int64
	CreatedAtBlk   int64
}

// SplitView is an immutable value-type snapshot of a treasury split.
type SplitView struct {
	ID                    uint64
	Title                 string
	Creator               address
	Recipients            []SplitRecipient
	TotalDistributedUgnot int64
	DistributionCount     uint64
	CreatedAtBlk          int64
}

// RealmStats is an immutable aggregate snapshot of realm accounting.
type RealmStats struct {
	ChainID                    string
	BlockHeight                int64
	StreamCount                int
	SplitCount                 int
	AuditCount                 int
	TotalStreamDepositedUgnot  int64
	TotalStreamLockedUgnot     int64
	TotalStreamClaimedUgnot    int64
	TotalStreamRefundedUgnot   int64
	TotalSplitDistributedUgnot int64
	LatestAuditDigest          string
}

func (s *Stream) lockedRemaining() int64 {
	return safeSubInt64(s.DepositUgnot, safeAddInt64(s.ClaimedUgnot, s.RefundedUgnot))
}

func (s *Stream) vestedAt(height int64) int64 {
	effectiveHeight := height
	if s.Canceled && s.CanceledAtBlk < effectiveHeight {
		effectiveHeight = s.CanceledAtBlk
	}
	if effectiveHeight < s.CliffHeight || effectiveHeight <= s.StartHeight {
		return 0
	}
	if effectiveHeight >= s.EndHeight {
		return s.DepositUgnot
	}
	elapsed := effectiveHeight - s.StartHeight
	duration := s.EndHeight - s.StartHeight
	return safeMulDivInt64(s.DepositUgnot, elapsed, duration)
}

func (s *Stream) claimableAt(height int64) int64 {
	if s.Canceled {
		return 0
	}
	vested := s.vestedAt(height)
	if vested <= s.ClaimedUgnot {
		return 0
	}
	return safeSubInt64(vested, s.ClaimedUgnot)
}

func (s *Stream) statusAt(height int64) StreamStatus {
	if s.Canceled {
		return StreamCanceled
	}
	if s.ClaimedUgnot >= s.DepositUgnot {
		return StreamCompleted
	}
	if height < s.CliffHeight {
		return StreamPendingCliff
	}
	if height >= s.EndHeight {
		return StreamVested
	}
	return StreamStreaming
}

func (s *Stream) toView(height int64) StreamView {
	return StreamView{
		ID:             s.ID,
		Title:          s.Title,
		Note:           s.Note,
		Sender:         s.Sender,
		Recipient:      s.Recipient,
		Status:         s.statusAt(height),
		DepositUgnot:   s.DepositUgnot,
		VestedUgnot:    s.vestedAt(height),
		ClaimedUgnot:   s.ClaimedUgnot,
		ClaimableUgnot: s.claimableAt(height),
		RefundedUgnot:  s.RefundedUgnot,
		LockedUgnot:    s.lockedRemaining(),
		StartHeight:    s.StartHeight,
		CliffHeight:    s.CliffHeight,
		EndHeight:      s.EndHeight,
		Cancelable:     s.Cancelable,
		Canceled:       s.Canceled,
		CanceledAtBlk:  s.CanceledAtBlk,
		CreatedAtBlk:   s.CreatedAtBlk,
	}
}

func (sp *Split) toView() SplitView {
	copied := make([]SplitRecipient, len(sp.Recipients))
	copy(copied, sp.Recipients)
	return SplitView{
		ID:                    sp.ID,
		Title:                 sp.Title,
		Creator:               sp.Creator,
		Recipients:            copied,
		TotalDistributedUgnot: sp.TotalDistributedUgnot,
		DistributionCount:     sp.DistributionCount,
		CreatedAtBlk:          sp.CreatedAtBlk,
	}
}

func padUint64Key(id uint64) string {
	raw := strconv.FormatUint(id, 10)
	if len(raw) >= 20 {
		return raw
	}
	zeros := "00000000000000000000"
	return zeros[:20-len(raw)] + raw
}

func safeAddInt64(a, b int64) int64 {
	if a < 0 || b < 0 {
		panic("negative ugnot amount not permitted")
	}
	if a > MaxInt64-b {
		panic("int64 overflow in ugnot accounting")
	}
	return a + b
}

func safeSubInt64(a, b int64) int64 {
	if b < 0 || a < b {
		panic("int64 underflow in ugnot accounting")
	}
	return a - b
}

// safeMulDivInt64 computes floor((a * b) / denom) without intermediate int64 overflow
// using exact 128-bit unsigned arithmetic for non-negative inputs and denom > 0.
func safeMulDivInt64(a, b, denom int64) int64 {
	if a < 0 || b < 0 || denom <= 0 {
		panic("invalid operands in safeMulDivInt64")
	}
	if a == 0 || b == 0 {
		return 0
	}
	ua := uint64(a)
	ub := uint64(b)
	ud := uint64(denom)

	if ua <= uint64(MaxInt64)/ub {
		return int64((ua * ub) / ud)
	}

	aLo, aHi := ua&0xffffffff, ua>>32
	bLo, bHi := ub&0xffffffff, ub>>32

	p0 := aLo * bLo
	p1 := aLo * bHi
	p2 := aHi * bLo
	p3 := aHi * bHi

	mid := (p0 >> 32) + (p1 & 0xffffffff) + (p2 & 0xffffffff)
	lo := (p0 & 0xffffffff) | (mid << 32)
	hi := p3 + (p1 >> 32) + (p2 >> 32) + (mid >> 32)

	require(hi < ud, "int64 overflow in safeMulDivInt64 quotient")

	var q uint64
	rem := hi
	for i := 63; i >= 0; i-- {
		bit := (lo >> uint(i)) & 1
		carry := rem >> 63
		rem = (rem << 1) | bit
		if carry == 1 || rem >= ud {
			rem -= ud
			q |= 1 << uint(i)
		}
	}
	require(q <= uint64(MaxInt64), "int64 overflow in safeMulDivInt64 result")
	return int64(q)
}

func require(cond bool, msg string) {
	if !cond {
		panic(msg)
	}
}
