# Chess Engine Options and Stockfish Upgrade Notes

Checked against live releases and package registries on **2026-12-13**.

## What the app uses now

- `chess-app/public/stockfish.js` — **Stockfish.js 18.0.7**, 9.3 MB, one worker file with the WASM payload embedded.
- Loaded by `new Worker('/stockfish.js', { type: 'classic' })` in `useChessGame.ts` and `OnlineGame.tsx`.
- The single `/stockfish.js` URL is a deliberate deployment contract: no separate `.wasm` sidecar, no special MIME setup.

## Stockfish is upgradable

| Item | Current / latest |
| --- | --- |
| Official Stockfish | **sf_19**, released 2026-09-05 |
| Stockfish.js package | **v19.0.2**, released 2026-12-10 |
| npm package | `stockfish@19.0.2` (contains all five flavors) |
| Current app bundle | Stockfish.js **18.0.7** |

### Stockfish 19 build flavors

From the stockfish.js v19.0.2 release notes:

| Flavor | Size | Threads | COOP/COEP | Files |
| --- | ---: | --- | --- | --- |
| Full | ~94 MB | Yes | Yes | `stockfish-19.js` + `.wasm` |
| Full single-threaded | ~94 MB | No | No | `stockfish-19-single.js` + `.wasm` |
| Lite | ~1.6 MB | Yes | Yes | `stockfish-19-lite.js` + `.wasm` |
| Lite single-threaded | ~1.7 MB | No | No | `stockfish-19-lite-single.js` + `.wasm` |
| ASM-JS | ~3 MB | No | No | `stockfish-19-asm.js` (one JS file) |

**None of the normal/lite builds is a single JS file any more.** The `.js` is a loader that expects the matching `.wasm` beside it.

### Upgrade options

1. **ASM-JS drop-in (single JS, no other changes)**
   - Replace `public/stockfish.js` with `stockfish-19-asm.js`.
   - Works with the existing worker URL and UCI protocol.
   - Much slower and weaker than WASM; acceptable as a fallback, not as the default engine.

2. **Lite single-threaded, two files (recommended quality/size)**
   - Add `public/stockfish-19-lite-single.js` and `public/stockfish-19-lite-single.wasm`.
   - Change the worker URL in `useChessGame.ts` and `OnlineGame.tsx`.
   - Update `nginx.conf` to serve `.wasm` as `application/wasm` and cache both assets.
   - `npx cap sync` copies `public/` into both native shells.
   - Keeps no SharedArrayBuffer / COOP / COEP requirements.
   - Breaks the “one `/stockfish.js` file” deployment contract.

3. **Full single-threaded (94 MB)**
   - Strongest, but too large for a good mobile first load. Not recommended.

4. **Custom embedded single-file build**
   - Build Stockfish.js with Emscripten `-s SINGLE_FILE=1`, or wrap the lite-single `.js` + `.wasm` in one base64 loader.
   - Keeps the current one-file contract while upgrading to 19.
   - Needs a reproducible build step and a fresh UCI smoke test; the upstream build script does not ship this flavor.

Current low-Elo behavior uses native `UCI_Elo` from 1320 upward plus app-side weakening below that. Re-test the 500–1300 behavior after any engine change because the candidate/random-move mix is tuned for Stockfish 18.

## Other engines that can run in the browser

| Engine | Packaging | UCI worker drop-in? | Notes |
| --- | --- | --- | --- |
| **Patricia 5.1** | `engine.js` (76 KB) + `engine.wasm` (5 MB) | No, but UCI-compatible worker | MIT. Modern, strong, clean release assets from `rkaluzny/patricia-wasm`. Best non-Stockfish option if a two-file asset pair is acceptable. |
| **Frozenight via `chess-engine-kit@0.1.0`** | Bundled worker + `.wasm` | No, API adapter | Experimental browser analysis API with multi-PV, progress, cancellation. The host app owns the board/PGN. Good for an analysis panel, not a raw `/engine.js` replacement. |
| **Fairy-Stockfish** | Native binaries only in latest `fairy_sf_14` | No official WASM release | Supports chess variants. The Stockfish.js 11 branch has variant support but is old. Not a drop-in standard-chess upgrade. |
| **Garbochess-JS** | Single JS file | No | Old, weak by modern standards, not a UCI worker. `glinscott/Garbochess-JS`. |
| **p4wn** | Single JS file | No | Small, old teaching engine; not competitive. |
| **js-chess-engine 2.4.6** | npm package, pure JS | No | Simple Node/browser engine, non-UCI, needs an adapter. Useful for tests or fallback, not for strong play. |
| **Sunfish JS ports** | Single JS file | No | Teaching engine, weak, non-UCI. |
| **Lichess `stockfish.wasm`** | `.js` + `.wasm` | No | Another Stockfish packaging; same sidecar requirement. |

## Recommendation

- **Do not switch engines just to have a second name.** Stockfish 19 lite-single is stronger than the current 18.0.7 bundle and smaller, but needs a two-file asset contract.
- If the one-file contract must stay: use `stockfish-19-asm.js` only as a temporary fallback, or invest in an embedded `SINGLE_FILE` build of 19 lite.
- If a two-file contract is acceptable: Stockfish 19 lite-single is the best default; **Patricia 5.1** is the best independent engine and is MIT-licensed.
- If the goal is analysis rather than play: evaluate `chess-engine-kit` / Frozenight for multi-PV and cancellation, keeping Stockfish for the game loop.

## Integration Checklist for Any Engine

1. Confirm the file runs as a classic worker and accepts `uci`, `isready`, `position fen`, `go`.
2. Confirm `bestmove` returns UCI moves for the existing parser.
3. Re-check low-Elo strength behavior and `UCI_Elo` support.
4. Update `public/` plus `nginx.conf` MIME/caching if a `.wasm` sidecar is added.
5. Run `npm run build`, `npx cap sync`, and the Stockfish browser spec.
6. Rebuild/reinstall the iOS and Android shells.
7. Verify the license and keep the upstream notice in the bundle.
