# Chess Engines

Checked against live releases and package registries on **2026-12-13**.

## What the app uses now

| Engine | Build | Where |
| --- | --- | --- |
| **Stockfish 19 Lite single-threaded** | `stockfish-19-lite-single.js` + `.wasm` | Web and iOS |
| **Patricia 5.1 single-threaded** | Custom WASM build: `engine.js` + `patricia-single.wasm` | Web and iOS |

- Assets live in `chess-app/public/engines/stockfish/` and `chess-app/public/engines/patricia/5.1-single-3/`.
- Stockfish is loaded as a classic Worker from `useChessGame.ts` and `OnlineGame.tsx`.
- Patricia is loaded on the document thread by `src/lib/patriciaEngine.ts`; its `ua_init`/`ua_command` bridge processes one UCI command at a time. Commands are deferred to a new task because Patricia’s `print` callbacks run inside `ua_command`, and re-entering the engine deadlocks its search.
- Both engines are selectable on web and iOS. Stockfish 19 is the default.
- Nginx serves `.wasm` as `application/wasm` and sets COOP/COEP. The single-threaded builds do not require SharedArrayBuffer, but the headers are kept for future threaded engines.

## Patricia runtime requirements

Patricia works on web and iOS only when **all** of these hold:

1. **Single-threaded WASM binary.** Do not use the published `rkaluzny/patricia-wasm` release. It is pthread-based, creates a nested pthread worker, initializes in WKWebView, and then never returns `bestmove`. The shipped build must have `std::thread` removed, `Barrier::arrive_and_wait()` as a no-op, and NNUE nets embedded as C arrays.
2. **Browser bridge, not raw stdin.** The binary must export `ua_init` and `ua_command`; `ua_init` initializes LMR/bitboards and the start position, and `ua_command` processes one UCI line. A raw `uci()` stdin loop cannot be driven from the browser.
3. **Main-thread loading.** `src/lib/patriciaEngine.ts` loads `engine.js` with a `<script>` tag and calls the `EngineFactory` on the document thread. Do not instantiate Patricia inside a Web Worker; WKWebView does not complete the pthread path there.
4. **Deferred commands.** Send every command with `setTimeout(..., 0)` rather than from inside Patricia’s `print` callback. Re-entering `ua_command` during a `print` callback deadlocks the search.
5. **Matching files and paths.**
   ```
   public/engines/patricia/5.1-single-3/engine.js
   public/engines/patricia/5.1-single-3/patricia-single.wasm
   ```
   Emscripten derives the wasm filename from the JS output name; `locateFile` must resolve it inside the same versioned directory. A 404 on the wasm appears as “Engine worker failed to start”.
6. **Versioned asset path.** WKWebView caches engine `.js` and `.wasm` by URL. Whenever the Patricia binary or loader changes, publish it under a new directory such as `5.1-single-3` (or a new version segment). Reusing `/engines/patricia/engine.js` can keep the old pthread loader cached and break the next move.
7. **Same-origin static serving.** `.wasm` must be served as `application/wasm`; `npm run build` and `npx cap sync` must copy the whole versioned directory into both `dist/` and the native `public/` bundle. No CSP may block the engine script or wasm fetch.
8. **Ladder contract.** Patricia exposes `Skill_Level` 1–21, not `UCI_Elo`. The app maps 500–2400 to `Skill_Level` 1–16 and caps depth/movetime at the low end. The evaluation bar stays blank for Patricia; do not request Stockfish analysis from the Patricia instance.
9. **Main-thread cost.** Search runs synchronously on the document thread. Keep movetimes short; a very long Patricia search blocks the UI and can trigger the iOS watchdog.
10. **Verification.** Confirm `id name Patricia 5.1`, `readyok`, `bestmove` after three consecutive human moves, and the official London/Caro-Kann tests for both engines. The Settings added in 2026-12-14 also shows the engine’s own `id name`.

### Patricia failure modes

| Symptom | Likely cause |
| --- | --- |
| “Engine worker failed to start” | `engine.js` or `patricia-single.wasm` 404, wrong filename, or stale cached loader |
| “memory access out of bounds” / `RuntimeError ... func(...cArgs)` | WASM stack or linear memory exhausted during search. Rebuild with `-sSTACK_SIZE=16777216`, `-sINITIAL_MEMORY=134217728`, and `-sMAXIMUM_MEMORY=1073741824`; the old 64 KiB-stack build aborted in longer games. |
| `uciok`/`readyok` then no `bestmove` | pthread/nested-worker build, or commands sent reentrantly from `print` |
| First move works, second fails | cached old Patricia loader at the old URL, or the human’s scripted move was illegal after a check |
| Engine reports Stockfish while Settings says Patricia | stale bundle; rebuild, version the assets, uninstall/reinstall |
| Move ignored with “Check!” | the requested move was illegal; the test must answer check deterministically |

## Elo ladder

- UI levels: 500–2400 in 100-point steps, shared by both engines.
- **Stockfish:** native `UCI_Elo` at 1320+, `UCI_LimitStrength`; below 1320 the app uses shallow searches, MultiPV candidates, and tapered random legal moves (45% at 500 down to 8% at 1300).
- **Patricia:** native `Skill_Level` 1–16 maps to 500–2400; depths/movetimes cap the low levels. Patricia’s own `Skill_Level` 21 is full strength and is not exposed.
- Both ladders need strength testing after engine or search-parameter changes.

## Patricia single-threaded build

The published Patricia WASM release is pthread-based and does not complete a search inside a WKWebView or a nested worker. The web build uses a custom single-threaded binary built from `Adam-Kulju/Patricia` with the Emscripten Docker image.

Build outline:

1. Replace the three `INCBIN` NNUE blobs in `engine/src/nnue.h` with generated C arrays (`nets_embedded.h`); WASM rejects `.section .rodata` inline asm.
2. In `uci.h`, run `search_position`/`search_human` directly instead of constructing `std::thread`; remove `std::thread s` joins.
3. In `utils.h`, make `Barrier::arrive_and_wait()` a no-op for the one-thread build.
4. Split `uci()` into `process_uci_line(line, thread_info, position)` plus the native stdin loop.
5. Add `wasm_bridge.cpp`:
   - `ua_init()` initializes LMR/bitboards, clears the game, sets the start position, prints the banner.
   - `ua_command(const char*)` calls `process_uci_line`.
6. Compile with the Docker image (no host Emscripten install):

```bash
docker run --rm -v "$PWD/patricia:/src" -w /src/engine \
  emscripten/emsdk:latest em++ \
  src/wasm_bridge.cpp src/fathom/src/tbprobe.c \
  -O2 -std=c++20 -I src \
  -sALLOW_MEMORY_GROWTH=1 \
  -sINITIAL_MEMORY=134217728 \
  -sMAXIMUM_MEMORY=1073741824 \
  -sSTACK_SIZE=16777216 \
  -sMODULARIZE=1 -sEXPORT_NAME=EngineFactory \
  -sEXPORTED_FUNCTIONS='_ua_init,_ua_command' \
  -sEXPORTED_RUNTIME_METHODS='ccall,cwrap' \
  -sENVIRONMENT=web,worker \
  -o /src/engine/patricia-single.js
```

Emscripten names the wasm after the JS output, so the build produces `patricia-single.js` and `patricia-single.wasm`. Install them under the versioned path, renaming only the JS entry point:

```bash
mkdir -p chess-app/public/engines/patricia/5.1-single-3
cp patricia-single.js   chess-app/public/engines/patricia/5.1-single-3/engine.js
cp patricia-single.wasm chess-app/public/engines/patricia/5.1-single-3/patricia-single.wasm
```

`engine.js` still requests `patricia-single.wasm`; `locateFile` maps that filename inside the same versioned directory. Do not rename the wasm without rebuilding the JS or patching its wasm filename.

Smoke test in Node before shipping:

```bash
printf 'uci\nisready\nposition startpos\ngo depth 4\nquit\n' | node patricia-node.js
```

The expected output ends with `bestmove <uci>`. Browser test: `tests/stockfish.spec.ts` and the live `engine-selector.spec.ts`.

## Stockfish 19

| Item | Version |
| --- | --- |
| Official Stockfish | **sf_19**, 2026-09-05 |
| Stockfish.js | **v19.0.2**, 2026-12-10 |
| npm | `stockfish@19.0.2` |
| App build | **Lite single-threaded** |

Stockfish 19 flavors:

| Flavor | Size | Threads | Files |
| --- | ---: | --- | --- |
| Full | ~94 MB | Yes | `.js` + `.wasm` |
| Full single-threaded | ~94 MB | No | `.js` + `.wasm` |
| Lite | ~1.6 MB | Yes | `.js` + `.wasm` |
| **Lite single-threaded** | **~1.7 MB** | **No** | **`.js` + `.wasm`** |
| ASM-JS | ~3 MB | No | one `.js` |

The app uses Lite single-threaded because it is small, strong, and needs no SharedArrayBuffer. The `.wasm` sidecar is served from `/engines/stockfish/`.

## Other browser engines

| Engine | Packaging | Raw UCI drop-in? | Notes |
| --- | --- | --- | --- |
| **Patricia 5.1** | `engine.js` + WASM | Custom `ua_command` bridge | MIT. Strong, modern; the single-threaded build is what the web app uses. |
| **Frozenight via `chess-engine-kit@0.1.0`** | Worker + `.wasm` | No, analysis API | Multi-PV/progress/cancellation; no SharedArrayBuffer. Good for an analysis panel. |
| **Fairy-Stockfish** | Native binaries only | No official WASM | Variant support; not a standard-chess drop-in. |
| **Garbochess-JS** | Single JS | No | Old, weak, not UCI. |
| **p4wn** | Single JS | No | Old teaching engine. |
| **js-chess-engine 2.4.6** | npm pure JS | No | Non-UCI, needs an adapter. |
| **Sunfish JS ports** | Single JS | No | Teaching engine, weak. |
| **Lichess `stockfish.wasm`** | `.js` + `.wasm` | No | Another Stockfish packaging. |

## Integration checklist

1. Confirm `uci`, `isready`, `position fen`, `go`, and `bestmove` in a browser worker or main-thread adapter.
2. Re-check the 500–1300 ladder and both engines’ strength after any search change.
3. Serve `.wasm` with `application/wasm`; update `nginx.conf` types/caching.
4. Run `npm run build`, `npx cap sync`, the browser engine specs, and the unit coverage suite.
5. Rebuild/reinstall the iOS/Android shells; verify the iOS shell still exposes only Stockfish.
6. Keep the upstream license notice with the bundled assets.
