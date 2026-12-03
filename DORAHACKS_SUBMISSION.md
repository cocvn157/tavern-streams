# DoraHacks Submission — TavernStreams (Gnome Tavern Hackathon | Gno.land)

- **Project Name:** TavernStreams
- **Tagline:** Deterministic block-height linear+cliff `ugnot` vesting streams and zero-dust basis-point (`10000` BPS) treasury splits on Gno.land.
- **GitHub Repository:** `https://github.com/cocvn157/tavern-streams`
- **Live Interactive Workbench:** `https://cocvn157.github.io/tavern-streams/`
- **Demo Video (MP4):** `https://cdn.jsdelivr.net/gh/cocvn157/tavern-streams@media/tavern-streams-demo.mp4`
- **Gno.land Realm Path (`onyx-1`):** `gno.land/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams`
- **Builder Key:** `g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4` (`@cocvn157`)
- **License:** MIT (`2026 Luu Quoc Trung (@cocvn157)`)

---

## Problem & Solution

Gno.land DAOs, grant committees, and protocol teams need native on-chain payroll vesting and multi-recipient treasury revenue splits without relying on off-chain spreadsheets or fragile integer division that leaks dust or overflows `int64`.

**TavernStreams** provides:
1. **Linear + Cliff `ugnot` Streams (`CreateStream`, `ClaimVested`, `CancelStream`)**
   - Block-height precision (`startHeight`, `cliffHeight`, `endHeight`) with exact 128-bit `safeMulDivInt64` (`uint64` high/low long division) preventing intermediate `int64` overflow for billion-GNOT deposits.
   - `CancelStream` freezes vesting at `runtime.ChainHeight()` and atomically settles `unclaimedVested` to the recipient and `deposit - vested` back to the sender (`toRecipient + toSender + priorClaimed == deposit`).
2. **Proportional Treasury Splits (`CreateSplit`, `DistributeSplit`)**
   - Enforces distinct valid `g1` addresses and basis points summing strictly to `10000`.
   - Routes integer floor-division remainder dust (`amount - sum(floor_i)`) deterministically to primary slot `[0]`, ensuring `0 ugnot` is ever stranded inside the realm.
3. **Interrealm v2 Security & Tamper-Evident Audit Chain**
   - Every state-mutating crossing function checks `cur.Previous().IsUserCall()` before inspecting `unsafe.OriginSend()`, eliminating intermediate `CodeRealm` / `MsgRun` spoofing.
   - Checks-Effects-Interactions ordering before `banker.NewBanker(banker.BankerTypeRealmSend, cur).SendCoins(...)`.
   - Chained SHA-256 (`crypto/sha256` + `encoding/hex`) audit ledger exposed directly in `gnoweb` via `Render("audit")`.
4. **Companion Workbench & Verification Suite**
   - Linux GitHub Actions CI building Gno `v1.8.0` and running `gno test -v` cleanly.
   - Calm Swiss/Nordic institutional ledger UI with SVG Vesting Curve & Block-Height Scrubber, Split Waterfall visualizer, `Render(path)` Explorer, 6-vector Adversarial Safety Lab, `52` Vitest tests, `tsc --noEmit` 0 errors, and copy-ready PowerShell `gnokey` commands for `onyx-1`.

---

## Exact `onyx-1` Deployment Commands (`tavern-builder`)

```powershell
gnokey maketx addpkg `
  -pkgpath "gno.land/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams" `
  -pkgdir ".\gno\r\cocvn157\tavernstreams" `
  -max-deposit "50000000ugnot" `
  -gas-fee 100000ugnot -gas-wanted 8000000 `
  -chainid "onyx-1" -remote "https://rpc.onyx.testnets.gno.land:443" `
  tavern-builder
```
