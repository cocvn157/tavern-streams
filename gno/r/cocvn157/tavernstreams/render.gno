package tavernstreams

import (
	"chain/runtime"
	"strconv"
	"strings"

	"gno.land/p/nt/ufmt/v0"
)

// Render serves deterministic gnoweb markdown views for:
//   - "" or "/"      : TavernStreams dashboard (streams + splits + TVL)
//   - "stream/<id>"  : Individual linear+cliff stream details
//   - "split/<id>"   : Individual BPS treasury split waterfall
//   - "audit"        : Tamper-evident SHA-256 chained audit ledger
//   - "safety"       : Realm security invariants & math bounds
func Render(path string) string {
	clean := strings.Trim(strings.TrimSpace(path), "/")
	if clean == "" {
		return renderHome()
	}

	parts := strings.Split(clean, "/")
	switch {
	case len(parts) == 2 && parts[0] == "stream":
		id, err := strconv.ParseUint(parts[1], 10, 64)
		if err != nil || id == 0 {
			return "# 404 — Invalid Stream ID\n\nExpected `/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams:stream/<id>`."
		}
		return renderStream(id)
	case len(parts) == 2 && parts[0] == "split":
		id, err := strconv.ParseUint(parts[1], 10, 64)
		if err != nil || id == 0 {
			return "# 404 — Invalid Split ID\n\nExpected `/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams:split/<id>`."
		}
		return renderSplit(id)
	case len(parts) == 1 && parts[0] == "audit":
		return renderAudit()
	case len(parts) == 1 && parts[0] == "safety":
		return renderSafety()
	default:
		return "# 404 — Route Not Found\n\nAvailable routes: `/`, `stream/<id>`, `split/<id>`, `audit`, `safety`."
	}
}

func renderHome() string {
	curHeight := runtime.ChainHeight()
	var sb strings.Builder
	sb.WriteString("# TavernStreams — Treasury Streaming & Split Realm\n\n")
	sb.WriteString("Deterministic block-height linear+cliff `ugnot` vesting streams and basis-point treasury splits on Gno.land with 128-bit overflow-safe math, EOA payment guards, and a chained SHA-256 audit ledger.\n\n")

	sb.WriteString("| Metric | Value |\n")
	sb.WriteString("|---|---|\n")
	sb.WriteString(ufmt.Sprintf("| Chain / Height | `%s` @ `#%d` |\n", runtime.ChainID(), curHeight))
	sb.WriteString(ufmt.Sprintf("| Streams / Splits | `%d` streams · `%d` splits |\n", streamsByID.Size(), splitsByID.Size()))
	sb.WriteString(ufmt.Sprintf("| Stream Deposits | `%d ugnot` |\n", totalStreamDepositedUgnot))
	sb.WriteString(ufmt.Sprintf("| Currently Locked in Streams | `%d ugnot` |\n", totalStreamLockedUgnot))
	sb.WriteString(ufmt.Sprintf("| Claimed from Streams | `%d ugnot` |\n", totalStreamClaimedUgnot))
	sb.WriteString(ufmt.Sprintf("| Refunded on Cancel | `%d ugnot` |\n", totalStreamRefundedUgnot))
	sb.WriteString(ufmt.Sprintf("| Distributed via Splits | `%d ugnot` |\n", totalSplitDistributedUgnot))
	sb.WriteString(ufmt.Sprintf("| Audit Chain Head | `%s` |\n\n", shortDigest(latestAuditDigest)))

	sb.WriteString("## Navigation\n\n")
	sb.WriteString("- [Audit Ledger (:audit)](/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams:audit)\n")
	sb.WriteString("- [Security Invariants (:safety)](/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams:safety)\n\n")

	sb.WriteString("## Vesting Streams\n\n")
	if streamsByID.Size() == 0 {
		sb.WriteString("_No streams created yet. Call `CreateStream` with `-send <deposit>ugnot` to lock a vesting schedule._\n\n")
	} else {
		sb.WriteString("| ID | Title | Status | Deposit | Claimable | Locked | Schedule | Detail |\n")
		sb.WriteString("|---|---|---|---|---|---|---|---|\n")
		streamsByID.ReverseIterate("", "", func(_ string, val any) bool {
			v := val.(*Stream).toView(curHeight)
			sb.WriteString(ufmt.Sprintf(
				"| #%d | %s | `%s` | %d | %d | %d | #%d -> #%d (cliff #%d) | [View](:stream/%d) |\n",
				v.ID,
				v.Title,
				string(v.Status),
				v.DepositUgnot,
				v.ClaimableUgnot,
				v.LockedUgnot,
				v.StartHeight,
				v.EndHeight,
				v.CliffHeight,
				v.ID,
			))
			return false
		})
		sb.WriteString("\n")
	}

	sb.WriteString("## Treasury Splits\n\n")
	if splitsByID.Size() == 0 {
		sb.WriteString("_No treasury splits registered yet. Call `CreateSplit` with recipients and BPS summing to `10000`._\n\n")
	} else {
		sb.WriteString("| ID | Title | Members | Total Distributed | Distributions | Detail |\n")
		sb.WriteString("|---|---|---|---|---|---|\n")
		splitsByID.ReverseIterate("", "", func(_ string, val any) bool {
			sp := val.(*Split)
			sb.WriteString(ufmt.Sprintf(
				"| #%d | %s | %d | %d ugnot | %d | [View](:split/%d) |\n",
				sp.ID,
				sp.Title,
				len(sp.Recipients),
				sp.TotalDistributedUgnot,
				sp.DistributionCount,
				sp.ID,
			))
			return false
		})
		sb.WriteString("\n")
	}

	sb.WriteString("## Recent Audit Trail\n\n")
	sb.WriteString(renderAuditTable(6))
	return sb.String()
}

func renderStream(id uint64) string {
	s, ok := streamsByID.Get(padUint64Key(id)).(*Stream)
	if !ok || s == nil {
		return ufmt.Sprintf("# 404 — Stream #%d Not Found\n\n[Back to TavernStreams](:)", id)
	}
	v := s.toView(runtime.ChainHeight())

	var sb strings.Builder
	sb.WriteString(ufmt.Sprintf("# Stream #%d — %s\n\n", v.ID, v.Title))
	if v.Note != "" {
		sb.WriteString(v.Note + "\n\n")
	}

	sb.WriteString("| Field | Value |\n")
	sb.WriteString("|---|---|\n")
	sb.WriteString(ufmt.Sprintf("| Status | `%s` |\n", string(v.Status)))
	sb.WriteString(ufmt.Sprintf("| Sender | `%s` |\n", v.Sender.String()))
	sb.WriteString(ufmt.Sprintf("| Recipient | `%s` |\n", v.Recipient.String()))
	sb.WriteString(ufmt.Sprintf("| Deposit | `%d ugnot` |\n", v.DepositUgnot))
	sb.WriteString(ufmt.Sprintf("| Vested (at #%d) | `%d ugnot` |\n", runtime.ChainHeight(), v.VestedUgnot))
	sb.WriteString(ufmt.Sprintf("| Claimed | `%d ugnot` |\n", v.ClaimedUgnot))
	sb.WriteString(ufmt.Sprintf("| Claimable Now | `%d ugnot` |\n", v.ClaimableUgnot))
	sb.WriteString(ufmt.Sprintf("| Refunded on Cancel | `%d ugnot` |\n", v.RefundedUgnot))
	sb.WriteString(ufmt.Sprintf("| Remaining Locked | `%d ugnot` |\n", v.LockedUgnot))
	sb.WriteString(ufmt.Sprintf("| Schedule Blocks | `start=#%d · cliff=#%d · end=#%d` |\n", v.StartHeight, v.CliffHeight, v.EndHeight))
	sb.WriteString(ufmt.Sprintf("| Cancelable | `%t` |\n", v.Cancelable))
	if v.Canceled {
		sb.WriteString(ufmt.Sprintf("| Canceled At Block | `#%d` |\n", v.CanceledAtBlk))
	}
	sb.WriteString("\n[Back to Dashboard](:) · [Audit Ledger](:audit)\n")
	return sb.String()
}

func renderSplit(id uint64) string {
	sp, ok := splitsByID.Get(padUint64Key(id)).(*Split)
	if !ok || sp == nil {
		return ufmt.Sprintf("# 404 — Split #%d Not Found\n\n[Back to TavernStreams](:)", id)
	}

	var sb strings.Builder
	sb.WriteString(ufmt.Sprintf("# Split #%d — %s\n\n", sp.ID, sp.Title))
	sb.WriteString("| Field | Value |\n")
	sb.WriteString("|---|---|\n")
	sb.WriteString(ufmt.Sprintf("| Creator | `%s` |\n", sp.Creator.String()))
	sb.WriteString(ufmt.Sprintf("| Total Distributed | `%d ugnot` |\n", sp.TotalDistributedUgnot))
	sb.WriteString(ufmt.Sprintf("| Distributions | `%d` |\n", sp.DistributionCount))
	sb.WriteString(ufmt.Sprintf("| Created At Block | `#%d` |\n\n", sp.CreatedAtBlk))

	sb.WriteString("## Proportional Waterfall (BPS Sum = 10000)\n\n")
	sb.WriteString("| Slot | Recipient | Basis Points | Share (%) | Total Received (ugnot) |\n")
	sb.WriteString("|---|---|---|---|---|\n")
	for i, r := range sp.Recipients {
		role := ""
		if i == 0 {
			role = " (primary/dust)"
		}
		pctWhole := r.BasisPoints / 100
		pctFrac := r.BasisPoints % 100
		sb.WriteString(ufmt.Sprintf(
			"| #%d%s | `%s` | %d | %d.%s%% | %d |\n",
			i,
			role,
			r.Address.String(),
			r.BasisPoints,
			pctWhole,
			padTwoDigits(pctFrac),
			r.TotalReceivedUgnot,
		))
	}

	sb.WriteString("\n[Back to Dashboard](:) · [Audit Ledger](:audit)\n")
	return sb.String()
}

func renderAudit() string {
	var sb strings.Builder
	sb.WriteString("# TavernStreams — Tamper-Evident Audit Ledger\n\n")
	sb.WriteString(ufmt.Sprintf("Chain head digest: `%s`\n\n", latestAuditDigest))
	sb.WriteString(renderAuditTable(60))
	sb.WriteString("\n[Back to Dashboard](:)\n")
	return sb.String()
}

func renderAuditTable(limit int) string {
	if auditsBySeq.Size() == 0 {
		return "_No audit entries recorded._\n"
	}
	var sb strings.Builder
	sb.WriteString("| Seq | Block | Action | Entity | Actor | Amount | Digest |\n")
	sb.WriteString("|---|---|---|---|---|---|---|\n")
	count := 0
	auditsBySeq.ReverseIterate("", "", func(_ string, val any) bool {
		e := val.(*AuditEntry)
		sb.WriteString(ufmt.Sprintf(
			"| #%d | %d | `%s` | %s #%d | `%s` | %d | `%s` |\n",
			e.Seq,
			e.Height,
			e.Action,
			e.EntityType,
			e.EntityID,
			shortAddr(e.Actor),
			e.AmountUgnot,
			shortDigest(e.Digest),
		))
		count++
		return count >= limit
	})
	return sb.String()
}

func renderSafety() string {
	var sb strings.Builder
	sb.WriteString("# TavernStreams — Security Invariants\n\n")
	sb.WriteString("1. **EOA Payment Boundary (`IsUserCall()` + `OriginSend()`):** `CreateStream`, `ClaimVested`, `CancelStream`, `CreateSplit`, and `DistributeSplit` reject intermediary code realms and `MsgRun` scripts.\n")
	sb.WriteString("2. **128-Bit Overflow-Safe Linear Vesting (`safeMulDivInt64`):** `deposit * elapsed / duration` uses exact 128-bit unsigned arithmetic so high-deposit `ugnot` streams never overflow `int64`.\n")
	sb.WriteString("3. **Cancel Pro-Rata Conservation:** `CancelStream` freezes vesting at `ChainHeight()`, enforces `toRecipient + toSender == lockedRemaining`, and commits state before `banker.SendCoins`.\n")
	sb.WriteString("4. **Strict BPS=10000 & Zero-Dust Conservation:** Splits reject duplicate addresses, require `sum(BPS) == 10000`, and assign integer division dust deterministically to slot `[0]`.\n")
	sb.WriteString("5. **No Mutable Pointer Leakage:** `GetStreamView`, `GetSplitView`, and `GetRealmStats` return defensive value copies rather than `*avl.Tree` or `*Stream` pointers.\n\n")
	sb.WriteString("[Back to Dashboard](:)\n")
	return sb.String()
}

func padTwoDigits(n int64) string {
	s := strconv.FormatInt(n, 10)
	if len(s) == 1 {
		return "0" + s
	}
	return s
}

func shortDigest(d string) string {
	if len(d) <= 16 {
		return d
	}
	return d[:10] + "..." + d[len(d)-6:]
}

func shortAddr(a address) string {
	s := a.String()
	if len(s) <= 14 {
		return s
	}
	return s[:8] + "..." + s[len(s)-4:]
}
