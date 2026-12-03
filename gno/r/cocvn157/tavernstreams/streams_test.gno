package tavernstreams

import (
	"chain"
	"chain/banker"
	"chain/runtime"
	"strings"
	"testing"
)

const (
	senderAddr     = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	recipientAddr  = address("g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj")
	recipient2Addr = address("g10p5yt46ypn5wey48zqevauwjlyaghh5vtdz7yg")
	recipient3Addr = address("g1ecely4gjy0yl6s9kt409ll330q9hk2lj9ls3ec")
)

func realmAddr() address {
	return chain.PackageAddress("gno.land/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams")
}

func assertPanics(t *testing.T, label string, fn func()) {
	t.Helper()
	if rec := revive(fn); rec == nil {
		t.Fatalf("expected panic for %s, but succeeded", label)
	}
}

func TestStreamCliffLinearVestClaimAndCancelConservation(cur realm, t *testing.T) {
	start := runtime.ChainHeight()
	cliff := start + 50
	end := start + 100

	testing.SetRealm(testing.NewUserRealm(senderAddr))
	testing.SetOriginCaller(senderAddr)
	testing.SetOriginSend(chain.NewCoins(chain.NewCoin("ugnot", 1000000)))
	testing.IssueCoins(realmAddr(), chain.NewCoins(chain.NewCoin("ugnot", 1000000)))

	id := CreateStream(
		cross(cur),
		"Core Contributor Vesting",
		"Linear 100-block stream with 50-block cliff",
		recipientAddr.String(),
		start,
		cliff,
		end,
		true,
	)
	if id != 1 {
		t.Fatalf("expected stream id 1, got %d", id)
	}

	// Before cliff: claim must abort and view must show PENDING_CLIFF with 0 vested
	testing.SkipHeights(49)
	v := GetStreamView(id)
	if v.Status != StreamPendingCliff || v.VestedUgnot != 0 || v.ClaimableUgnot != 0 {
		t.Fatalf("unexpected pre-cliff view: %+v", v)
	}
	testing.SetRealm(testing.NewUserRealm(recipientAddr))
	testing.SetOriginSend(chain.Coins{})
	assertPanics(t, "Claim before cliff", func() {
		ClaimVested(cross(cur), id)
	})

	// At cliff (+1 block -> total +50): 50% vested = 500,000 ugnot claimable
	testing.SkipHeights(1)
	v = GetStreamView(id)
	if v.Status != StreamStreaming || v.VestedUgnot != 500000 || v.ClaimableUgnot != 500000 {
		t.Fatalf("expected 500000 vested at cliff, got %+v", v)
	}
	claimed := ClaimVested(cross(cur), id)
	if claimed != 500000 {
		t.Fatalf("expected 500000 claimed, got %d", claimed)
	}

	// Advance +25 blocks (total +75): 75% vested = 750,000, claimable = 250,000
	testing.SkipHeights(25)
	v = GetStreamView(id)
	if v.VestedUgnot != 750000 || v.ClaimableUgnot != 250000 || v.LockedUgnot != 500000 {
		t.Fatalf("expected 750k vested / 250k claimable, got %+v", v)
	}

	// Sender cancels at +75: recipient receives 250,000 uncollected vested, sender gets 250,000 refund
	testing.SetRealm(testing.NewUserRealm(senderAddr))
	toRecip, toSender := CancelStream(cross(cur), id)
	if toRecip != 250000 || toSender != 250000 {
		t.Fatalf("expected 250000/250000 cancel split, got %d/%d", toRecip, toSender)
	}

	v = GetStreamView(id)
	if v.Status != StreamCanceled || v.ClaimedUgnot != 750000 || v.RefundedUgnot != 250000 || v.LockedUgnot != 0 {
		t.Fatalf("conservation check failed post-cancel: %+v", v)
	}
	if v.ClaimedUgnot+v.RefundedUgnot != v.DepositUgnot {
		t.Fatalf("claimed + refunded (%d) != deposit (%d)", v.ClaimedUgnot+v.RefundedUgnot, v.DepositUgnot)
	}

	// Recipient balance reflects 500k + 250k = 750k ugnot
	recipBal := banker.NewReadonlyBanker().GetCoin(recipientAddr, "ugnot")
	if recipBal < 750000 {
		t.Fatalf("expected recipient balance >= 750000, got %d", recipBal)
	}

	// Render routes check
	home := Render("")
	if !strings.Contains(home, "Core Contributor Vesting") {
		t.Fatalf("expected Render home to contain stream title")
	}
	detail := Render("stream/1")
	if !strings.Contains(detail, "CANCELED") {
		t.Fatalf("expected Render stream/1 to show CANCELED")
	}
}

func TestSplitDistributionWithPrimeDustConservation(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(senderAddr))
	testing.SetOriginSend(chain.Coins{})

	// Invalid BPS sum must panic
	assertPanics(t, "BPS sum != 10000", func() {
		CreateSplit(
			cross(cur),
			"Bad Split",
			recipientAddr.String()+","+recipient2Addr.String(),
			"5000,4000",
		)
	})

	// Duplicate recipient must panic
	assertPanics(t, "Duplicate split recipient", func() {
		CreateSplit(
			cross(cur),
			"Dup Split",
			recipientAddr.String()+","+recipientAddr.String(),
			"5000,5000",
		)
	})

	// Valid 3-way split: 50.00% / 30.00% / 20.00%
	splitID := CreateSplit(
		cross(cur),
		"Tavern Grants Waterfall",
		recipientAddr.String()+","+recipient2Addr.String()+","+recipient3Addr.String(),
		"5000,3000,2000",
	)
	if splitID != 1 {
		t.Fatalf("expected split id 1, got %d", splitID)
	}

	// Distribute prime amount 1000001 ugnot -> dust = 1 ugnot goes deterministically to slot 0
	const primeAmount = int64(1000001)
	before0 := banker.NewReadonlyBanker().GetCoin(recipientAddr, "ugnot")
	before1 := banker.NewReadonlyBanker().GetCoin(recipient2Addr, "ugnot")
	before2 := banker.NewReadonlyBanker().GetCoin(recipient3Addr, "ugnot")

	testing.SetOriginSend(chain.NewCoins(chain.NewCoin("ugnot", primeAmount)))
	testing.IssueCoins(realmAddr(), chain.NewCoins(chain.NewCoin("ugnot", primeAmount)))

	dist := DistributeSplit(cross(cur), splitID)
	if dist != primeAmount {
		t.Fatalf("expected %d distributed, got %d", primeAmount, dist)
	}

	after0 := banker.NewReadonlyBanker().GetCoin(recipientAddr, "ugnot")
	after1 := banker.NewReadonlyBanker().GetCoin(recipient2Addr, "ugnot")
	after2 := banker.NewReadonlyBanker().GetCoin(recipient3Addr, "ugnot")

	if after0-before0 != 500001 {
		t.Fatalf("expected primary recipient to get 500001 (500000+1 dust), got %d", after0-before0)
	}
	if after1-before1 != 300000 {
		t.Fatalf("expected slot 1 to get 300000, got %d", after1-before1)
	}
	if after2-before2 != 200000 {
		t.Fatalf("expected slot 2 to get 200000, got %d", after2-before2)
	}

	sv := GetSplitView(splitID)
	if sv.TotalDistributedUgnot != primeAmount || sv.DistributionCount != 1 {
		t.Fatalf("unexpected split view: %+v", sv)
	}

	splitMd := Render("split/1")
	if !strings.Contains(splitMd, "Tavern Grants Waterfall") || !strings.Contains(splitMd, "50.00%") {
		t.Fatalf("expected Render split/1 to show title and 50.00%%")
	}
}

func TestOverflowSafeMulDivAndSecurityGuards(cur realm, t *testing.T) {
	// 1. Verify safeMulDivInt64 handles 128-bit intermediate product (1e15 * 1e7 > MaxInt64)
	res := safeMulDivInt64(1000000000000000, 10000000, 20000000)
	if res != 500000000000000 {
		t.Fatalf("expected 500000000000000, got %d", res)
	}
	resZero := safeMulDivInt64(0, 10000000, 20000000)
	if resZero != 0 {
		t.Fatalf("expected 0, got %d", resZero)
	}

	// 2. CodeRealm MITM cannot spoof OriginSend on CreateStream or DistributeSplit
	start := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/mitm"))
	testing.SetOriginSend(chain.NewCoins(chain.NewCoin("ugnot", 500000)))
	assertPanics(t, "CodeRealm CreateStream", func() {
		CreateStream(cross(cur), "MITM Stream", "Spoofed", recipientAddr.String(), start, start, start+100, true)
	})
	assertPanics(t, "CodeRealm DistributeSplit", func() {
		DistributeSplit(cross(cur), 1)
	})

	// 3. EOA invalid bounds (zero deposit, invalid cliff < start) must abort
	testing.SetRealm(testing.NewUserRealm(senderAddr))
	testing.SetOriginSend(chain.Coins{})
	assertPanics(t, "Zero deposit CreateStream", func() {
		CreateStream(cross(cur), "Zero Deposit", "No coins", recipientAddr.String(), start, start, start+100, true)
	})
	testing.SetOriginSend(chain.NewCoins(chain.NewCoin("ugnot", 100000)))
	assertPanics(t, "Cliff before start", func() {
		CreateStream(cross(cur), "Bad Cliff", "Cliff < Start", recipientAddr.String(), start+10, start+5, start+100, true)
	})

	// 4. Create irrevocable (non-cancelable) stream and verify CancelStream aborts
	testing.SetOriginSend(chain.NewCoins(chain.NewCoin("ugnot", 400000)))
	testing.IssueCoins(realmAddr(), chain.NewCoins(chain.NewCoin("ugnot", 400000)))
	s2 := CreateStream(cross(cur), "Irrevocable Grant", "Non-cancelable", recipientAddr.String(), start, start, start+100, false)

	assertPanics(t, "Cancel non-cancelable stream", func() {
		CancelStream(cross(cur), s2)
	})

	// Stranger cannot claim recipient's stream
	testing.SkipHeights(100)
	testing.SetRealm(testing.NewUserRealm(recipient3Addr))
	testing.SetOriginSend(chain.Coins{})
	assertPanics(t, "Stranger ClaimVested", func() {
		ClaimVested(cross(cur), s2)
	})

	// Recipient claims full 400,000 ugnot at endHeight -> COMPLETED, second claim aborts
	testing.SetRealm(testing.NewUserRealm(recipientAddr))
	full := ClaimVested(cross(cur), s2)
	if full != 400000 {
		t.Fatalf("expected 400000 claimed, got %d", full)
	}
	assertPanics(t, "Double claim after completion", func() {
		ClaimVested(cross(cur), s2)
	})
	v2 := GetStreamView(s2)
	if v2.Status != StreamCompleted || v2.LockedUgnot != 0 {
		t.Fatalf("expected COMPLETED with 0 locked, got %+v", v2)
	}

	stats := GetRealmStats()
	if stats.StreamCount < 2 || stats.AuditCount < 4 {
		t.Fatalf("unexpected realm stats: %+v", stats)
	}

	// Render audit & safety routes
	if !strings.Contains(Render("audit"), "STREAM_CLAIMED") {
		t.Fatalf("expected audit route to include STREAM_CLAIMED")
	}
	if !strings.Contains(Render("safety"), "safeMulDivInt64") {
		t.Fatalf("expected safety route to document safeMulDivInt64")
	}
	if !strings.Contains(Render("unknown"), "404") {
		t.Fatalf("expected unknown route to return 404")
	}
}
