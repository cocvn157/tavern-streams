# TavernStreams

**Deterministic block-height linear+cliff `ugnot` vesting streams and proportional basis-point (`10000` BPS) treasury splits for Gno.land (`onyx-1` / `gnoland-1`).**

Built as an independent entry for **Gnome Tavern Hackathon | Gno.land** (`https://dorahacks.io/hackathon/gnome-tavern/detail`).

- **Live Workbench (GitHub Pages):** `https://cocvn157.github.io/tavern-streams/`
- **Demo Video (1280x720 MP4):** `https://cdn.jsdelivr.net/gh/cocvn157/tavern-streams@media/tavern-streams-demo.mp4`
- **Realm Path (`onyx-1`):** `gno.land/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams`
- **Linux Gno v1.8.0 CI:** [Gno Realm CI Workflow](https://github.com/cocvn157/tavern-streams/actions/workflows/gno-ci.yml)

![TavernStreams Workbench Screenshot](./demo/screenshot.png)

---

## Core Architecture

TavernStreams ships two synchronized deliverables:

1. **Idiomatic Gno v0.9 Realm (`gno/r/cocvn157/tavernstreams/`)**
   - `gnomod.toml` — `module = "gno.land/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams"`, `gno = "0.9"`.
   - `types.gno` — `Stream`, `Split`, `AuditEntry`, immutable snapshot views (`StreamView`, `SplitView`, `RealmStats`), and exact 128-bit `safeMulDivInt64` + `safeAddInt64` / `safeSubInt64` accounting.
   - `streams.gno` — Crossing functions (`CreateStream`, `ClaimVested`, `CancelStream`, `CreateSplit`, `DistributeSplit`) with EOA `cur.Previous().IsUserCall()` + `unsafe.OriginSend()` guards, checks-effects-interactions `banker.NewBanker(banker.BankerTypeRealmSend, cur)` payouts, deterministic primary-slot (`[0]`) remainder dust conservation, and chained SHA-256 audit digests (`crypto/sha256` + `encoding/hex`).
   - `render.gno` — Deterministic `gnoweb` `Render(path)` router serving `/`, `stream/<id>`, `split/<id>`, `audit`, and `safety`.
   - `streams_test.gno` — Gno v1.8.0 unit tests verified on Linux GitHub Actions CI (`gno test -v .`), covering cliff lock, linear vest, claim, pro-rata cancel conservation, prime-amount `1000001 ugnot` BPS split dust routing, `Render()` routes, 128-bit `safeMulDivInt64`, and cross-realm `testing.NewCodeRealm` MITM aborts.

2. **Treasury Stream & Cliff Vesting Workbench (`src/`)**
   - **Streams & Vesting Curve**: Bit-for-bit TypeScript mirror (`BigInt` 128-bit math + `sha256Hex`) with an interactive SVG Vesting Curve & Block-Height Scrubber, actor switcher, block advancement, `ClaimVested`, and `CancelStream`.
   - **Proportional Treasury Splits**: Multi-segment waterfall bar, `10000` BPS validator, and prime-amount dust routing visualizer.
   - **Deterministic `Render(path)` Explorer**: Live `gnoweb`-style markdown viewer and raw markdown inspector for `:`, `:stream/<id>`, `:split/<id>`, `:audit`, and `:safety`.
   - **Adversarial Safety Lab**: 6 real attack simulations (`CodeRealm` MITM spoof, pre-cliff withdrawal, stranger claim, cancel irrevocable stream, BPS != 10000, and 128-bit/int64 overflow guard).
   - **PowerShell `gnokey` CLI & Source Inspector**: Copy-ready `gnokey maketx addpkg` and `maketx call` commands for `tavern-builder` on `onyx-1`, `test12`, and `gnoland-1`, plus JSON audit proof export.

---

## Security Invariants

1. **EOA Payment Boundary (`cur.Previous().IsUserCall()` + `unsafe.OriginSend()`)**: Rejects intermediary code realms and ephemeral `MsgRun` scripts before inspecting attached `ugnot`.
2. **128-Bit Overflow-Safe Linear Vesting (`safeMulDivInt64`)**: Computes `floor((deposit * elapsed) / duration)` via exact 128-bit unsigned arithmetic so large `ugnot` deposits never overflow `int64`.
3. **Cancel Pro-Rata Conservation**: `CancelStream` freezes vesting at `runtime.ChainHeight()`, settles `unclaimedVested` to `Recipient` and `deposit - vested` to `Sender` (`toRecipient + toSender + priorClaimed == deposit`), and commits state before `banker.SendCoins`.
4. **Strict BPS=10000 & Zero-Dust Conservation**: `CreateSplit` enforces unique `g1` addresses summing strictly to `10000` BPS; `DistributeSplit` routes integer remainder dust (`amount - sum(floor_i)`) deterministically to slot `[0]`, leaving `0 ugnot` stranded.
5. **Defensive Snapshot Queries**: `GetStreamView`, `GetSplitView`, and `GetRealmStats` return value copies rather than mutable `*avl.Tree` or `*Stream` pointers.

---

## Local Verification & `onyx-1` Deployment

### TypeScript Workbench & 52 Vitest Tests

```powershell
npm.cmd install
npm.cmd run typecheck   # tsc --noEmit (0 errors)
npm.cmd test            # 52 Vitest unit & UI tests
npm.cmd run build       # Vite production build -> dist/
```

### Deploy & Call on `onyx-1` (`tavern-builder` / `g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4`)

```powershell
# 1. Deploy realm package
gnokey maketx addpkg `
  -pkgpath "gno.land/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams" `
  -pkgdir ".\gno\r\cocvn157\tavernstreams" `
  -max-deposit "50000000ugnot" `
  -gas-fee 100000ugnot -gas-wanted 8000000 `
  -chainid "onyx-1" -remote "https://rpc.onyx.testnets.gno.land:443" `
  tavern-builder

# 2. Lock a linear+cliff ugnot stream (1,000,000 ugnot)
gnokey maketx call `
  -pkgpath "gno.land/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams" `
  -func "CreateStream" `
  -args "Core Contributor Vesting" `
  -args "50-block cliff + linear schedule" `
  -args "g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj" `
  -args "104260" -args "104310" -args "104460" -args "true" `
  -send "1000000ugnot" `
  -gas-fee 100000ugnot -gas-wanted 8000000 `
  -chainid "onyx-1" -remote "https://rpc.onyx.testnets.gno.land:443" `
  tavern-builder

# 3. Register a 10000 BPS treasury split and distribute 1,000,001 ugnot
gnokey maketx call `
  -pkgpath "gno.land/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams" `
  -func "CreateSplit" `
  -args "Tavern Grants Waterfall" `
  -args "g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj,g10p5yt46ypn5wey48zqevauwjlyaghh5vtdz7yg,g1ecely4gjy0yl6s9kt409ll330q9hk2lj9ls3ec" `
  -args "5000,3000,2000" `
  -gas-fee 100000ugnot -gas-wanted 8000000 `
  -chainid "onyx-1" -remote "https://rpc.onyx.testnets.gno.land:443" `
  tavern-builder

gnokey maketx call `
  -pkgpath "gno.land/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams" `
  -func "DistributeSplit" -args "1" -send "1000001ugnot" `
  -gas-fee 100000ugnot -gas-wanted 8000000 `
  -chainid "onyx-1" -remote "https://rpc.onyx.testnets.gno.land:443" `
  tavern-builder

# 4. Query gnoweb Render() output
gnokey query -remote "https://rpc.onyx.testnets.gno.land:443" vm/qrender -data "gno.land/r/g1fhl5xrwkjy3enekd3puz5w8j2d4252uwhewdf4/tavernstreams:"
```

---

## License

[MIT](./LICENSE) — Copyright (c) 2026 Luu Quoc Trung (`@cocvn157`)
