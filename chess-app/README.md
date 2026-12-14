# Chess Frontend

React + TypeScript frontend for Chess Tempo. It provides local chess, Stockfish play, online multiplayer, PGN study, user profile, and rated game history.

## Architecture

### App Shell

- `src/App.tsx` owns BrowserRouter routes, authenticated layout, top navigation, and links to Home, Lobby, Local Game, Online Game, PGN Study, Profile, and History.
- `src/components/Home.tsx` defaults the Single Player card to Human playing White vs Stockfish. Human-as-black Stockfish play is available from the Stockfish color picker, and local Human-vs-Human remains available from the game-mode dropdown on the local board.
- `src/main.tsx` mounts the React application.
- `src/index.css` contains the shared board, panel, responsive, and history styles. Desktop uses sidebars, tablet stacks panels below the board, and phone layouts use a full-width board.

### State And Context

- `src/context/AuthContext.tsx` stores the authenticated user, access token, loading state, profile refresh, and profile update actions.
- `src/context/GameWebSocketContext.tsx` owns WebSocket connection state, lobby state, active online game state, draw offers, and multiplayer actions.
- `src/lib/auth.ts` stores JWT access tokens, refresh tokens, and serialized user profile data.
- `src/lib/api.ts` wraps REST calls for auth, profile, Elo stats, game history, and Stockfish game recording.
- `src/lib/ws.ts` creates the browser WebSocket connection to `/ws`.

### Chess Engine Layer

- `src/engine/types.ts` defines piece ids, coordinates, move types, game status, Stockfish strength levels from 500 to 2400 Elo, and text chess symbols.
- `public/engines/stockfish/` contains Stockfish 19 Lite single-threaded as a `.js` + `.wasm` pair. `public/engines/patricia/5.1-single-3/` contains Patricia 5.1 as a custom single-threaded WASM build (`engine.js` + `patricia-single.wasm`); both engines are selectable on web and iOS.
- `src/lib/patriciaEngine.ts` loads Patricia on the document thread and defers each UCI command so its print callbacks cannot re-enter the engine. Stockfish 19 remains the default.
- `src/engine/logic.ts` contains reusable board logic: move generation, legal move filtering, attack detection, check/checkmate/stalemate, castling, en passant, and promotion.
- `src/engine/notation.ts` handles FEN, PGN, and UCI helpers.
- `src/engine/pgn.ts` parses PGN and replays SAN through legal move resolution so ambiguous moves and pawn moves such as `d4` select the correct source square.

### Local And Stockfish Play

- `src/hooks/useChessGame.ts` is the source of truth for local board behavior.
- It owns board state, selected square, legal move list, captures, clocks, Stockfish worker lifecycle, sounds, SAN move history, PGN export, and game-end detection.
- Stockfish is driven with the UCI flow used by the browser worker: `uci`, `isready`, `setoption`, `ucinewgame`, `position fen ...`, and `go ...`.
- Stockfish 19 reports native `UCI_Elo` support from 1320 upward. For selected UI levels below 1320, the hook disables native ELO limiting, requests shallow searches, enables MultiPV, and mixes nearby evaluated candidates with tapered random legal moves. The random legal move chance starts at 45% for 500 Elo and drops to 8% by 1300 Elo; 1400+ uses native strength without random moves. Patricia maps 500–2400 to its native `Skill_Level` 1–16 ladder and uses depth/movetime caps at the low end.
- Stockfish games post completed results to `/api/users/me/history/stockfish` with the selected Stockfish Elo, player color, result, move count, and duration.
- Human players can retract their latest move against Stockfish up to 3 times per game. Using any retract makes that Stockfish game unrated, so it is not posted to ELO history.
- Human-as-black games flip the board so black pieces are at the bottom.

### Online Multiplayer

- `src/components/Lobby.tsx` joins/leaves the waiting lobby and creates or joins games.
- `src/components/OnlineGame.tsx` renders the synchronized board, clocks, move history, captured pieces, draw/resign controls, game-over state, and leave-game guard.
- Online boards reuse the same `Board` and `Square` components as local play. Legal move hints and check/checkmate clues are derived from the received FEN and local engine helpers.
- Multiplayer sound effects mirror local board sounds for moves, captures, illegal moves, check, checkmate, stalemate, and promotion.

### Board Components

- `src/components/Board.tsx` renders the 8x8 grid, supports white/black orientation, highlights last move, selected squares, legal targets, and the checked king. Optional `arrows` and `highlights` props feed `BoardAnnotations.tsx`.
- `src/components/BoardAnnotations.tsx` renders SVG plan arrows and key-square rings; it is shared by lessons and exercises.
- `src/components/Square.tsx` renders individual squares with text chess symbols, coordinate labels, legal dots/rings, and mobile-safe piece styling.
- `src/components/Clock.tsx`, `CapturedPieces.tsx`, `MoveHistory.tsx`, `StatusBar.tsx`, `EvalBar.tsx`, `Settings.tsx`, and `Controls.tsx` compose the game surfaces around the board.

### Profile And History

- `src/components/Profile.tsx` edits display name and avatar, and shows current Elo, games, wins, and draws.
- `src/components/GameHistory.tsx` fetches `/api/users/me/elo` and `/api/users/me/history?limit=50`, then displays last 50 rated games and last-10 Stockfish performance.
- The top navigation shows the current user Elo and links directly to Profile and History.

### PGN Study

- `src/components/PGNLoader.tsx` accepts pasted or uploaded PGN, parses headers and moves, replays positions, and provides first/previous/next/last navigation.
- It uses the same board renderer as live games, so orientation, coordinates, last-move highlighting, and piece styling remain consistent.

### Theory School

- `src/data/theory/lessons/*.json` contains the bundled course catalogue: 68 lessons, 1,320 positions, 101 exercises.
- `src/data/index.ts` auto-discovers lesson JSON, sorts by category/difficulty/title, and exposes position/exercise counters.
- `src/components/Learn.tsx` is the dashboard with overall/category progress and a Continue card. `LessonsList.tsx` adds search, difficulty filters, and per-lesson progress.
- `src/components/TheoryLesson.tsx` renders the lesson board, section navigation, hints, solution arrows, flip/aids/reset controls, keyboard navigation, and resume.
- `src/components/ExerciseBoard.tsx` runs scored exercises with alternatives, auto opponent replies, hints, play-solution, retry, and completion.
- `src/components/BoardAnnotations.tsx` draws plan arrows and key-square highlights over `Board`.
- `src/lib/theoryBoard.ts` parses lesson FENs, resolves SAN/UCI expected moves, applies castling/en passant/promotion correctly, and computes progress.
- `src/context/TheoryContext.tsx` merges localStorage progress with `/api/theory/progress`.

Lesson JSON schema, authoring steps, validation scripts, exercise semantics, and common pitfalls are documented in `../docs/THEORY-SCHOOL.md`. Engine upgrade paths are in `../docs/ENGINE-OPTIONS.md`.

Patricia runtime requirements (do not skip these when changing the engine):

- The published pthread WASM does not work in WKWebView. The app ships a **custom single-threaded build** with `std::thread` removed and embedded NNUE nets.
- Build it with a **16 MB WASM stack** and **128 MB initial memory** (`-sSTACK_SIZE=16777216 -sINITIAL_MEMORY=134217728`). The default 64 KiB stack aborted with “memory access out of bounds” in longer games.
- Load it on the **document thread**, not in a Web Worker. Defer each command so `print` callbacks cannot re-enter `ua_command`.
- Keep the versioned path `public/engines/patricia/5.1-single-3/` and bump it whenever the binary changes; WKWebView caches `engine.js`/`.wasm` by URL.
- Ship `engine.js` plus the exact wasm filename it requests, usually `patricia-single.wasm`.
- The full requirement list and failure-mode table are in `../docs/ENGINE-OPTIONS.md`.

## Responsive Layout

- **Desktop and laptop**: board centered with evaluation/captured panel on the left and settings/history panel on the right.
- **Tablet**: board remains centered and panels wrap below the board in two-column style where space allows.
- **Mobile**: board fills available width, clocks and buttons shrink, side panels stack, move history height is capped, and text chess glyphs prevent mobile emoji-style black pawn rendering for white pawns.

## Build

```bash
npm install
npm run build
```

The build emits a Vite static bundle for the Nginx production image.

## Development

```bash
npm run dev
```

The Vite dev server runs the frontend locally. In the full app, Docker Compose serves the production frontend on `http://localhost:3001` and proxies API/WebSocket traffic to the backend container.

## Mobile Shells

Capacitor is configured for Android and iOS in `capacitor.config.ts`.

- App id: `io.levelg.chess`
- App name: `Chess Tempo`
- Bundled app assets: `dist`
- Remote API/WebSocket endpoint: `https://chess-chess-project.apps.ocp-think.levelg.io`
- Android: uses Android System WebView / Chrome-backed WebView.
- iOS: uses WKWebView, as required by iPhone/iPad platform rules.

The native shells bundle the web app so Local Human-vs-Human, Human-vs-Stockfish, and PGN study can run offline. Login, profile/history sync, lobby, online games, and WebSockets use the private OpenShift route when phones and tablets are on a network that can resolve and reach it.

In native builds only, the last logged-in account remains usable for offline local play if the server cannot be reached. Login and register screens also expose Continue offline so the player can return to the local app shell without server access. Completed Stockfish games are saved on-device first and synced to server history later when the account is logged in and the route is reachable. Browser builds keep live server validation for auth.

Screenshots:

<p>
  <img src="../docs/screenshots/android-local-settings.png" alt="Android local game settings" width="260">
  <img src="../docs/screenshots/ios-iphone-local-settings.png" alt="iPhone local game settings" width="260">
  <img src="../docs/screenshots/ios-ipad-home.png" alt="iPad local game settings" width="360">
</p>

```bash
npm run cap:sync
npm run cap:open:android
npm run cap:open:ios
```

Run `cap:sync` after frontend or Capacitor config changes before opening Android Studio or Xcode.

**iOS scene lifecycle (Capacitor 9).** The app target must include `App.swift`, `CapacitorView.swift`, and `SceneDelegate.swift`, with `AppDelegate` acting as a `UIApplicationDelegateAdaptor` and `Info.plist` declaring `UIApplicationSceneManifest`. Without this, iOS 27 crashes at launch with `UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`. The current project already has this layout; do not delete `App.swift` or restore `Main.storyboard`.

**Android Cordova compatibility.** With Capacitor 9 and no Cordova plugins, `npx cap sync android` can regenerate `android/capacitor-cordova-android-plugins/build.gradle` with a reference to `cdvPluginPostBuildExtras` before it is defined. If Gradle fails with `Could not get unknown property 'cdvPluginPostBuildExtras'`, add:

```gradle
if (!project.hasProperty('cdvPluginPostBuildExtras')) {
    ext.cdvPluginPostBuildExtras = []
}
```

before the `for (def func : cdvPluginPostBuildExtras)` loop.

### Native Release Deployment

The native apps embed the current Vite production bundle. Always rebuild and sync the web app before making an Android or iOS release:

```bash
cd chess-app
npm install
npm run build
npx cap sync
```

`npm run build` writes `dist/`. `npx cap sync` copies that build into Android and iOS:

- `android/app/src/main/assets/public`
- `ios/App/App/public`

This step is required after changes to React components, CSS, `public/` assets, Stockfish, routes, auth/API config, or `capacitor.config.ts`.

#### Android Release APK

Build the release APK and Android App Bundle:

```bash
cd chess-app/android
./gradlew :app:assembleRelease
./gradlew :app:bundleRelease
```

Outputs:

- `android/app/build/outputs/apk/release/app-release-unsigned.apk`
- `android/app/build/outputs/bundle/release/app-release.aab`

For local sideload testing, align and sign the APK. This example uses the local debug keystore and is not for Play Store distribution:

```bash
cd chess-app
~/Library/Android/sdk/build-tools/37.0.0/zipalign -v -p 4 \
  android/app/build/outputs/apk/release/app-release-unsigned.apk \
  android/app/build/outputs/apk/release/app-release-debug-signed.apk

~/Library/Android/sdk/build-tools/37.0.0/apksigner sign \
  --ks android/app/debug.keystore \
  --ks-pass pass:android \
  --ks-key-alias chess_debug \
  --key-pass pass:android \
  android/app/build/outputs/apk/release/app-release-debug-signed.apk

~/Library/Android/sdk/build-tools/37.0.0/apksigner verify --verbose \
  android/app/build/outputs/apk/release/app-release-debug-signed.apk
```

Install directly over USB:

```bash
adb uninstall io.levelg.chess
adb install -r android/app/build/outputs/apk/release/app-release-debug-signed.apk
```

If Android reports `INSTALL_FAILED_UPDATE_INCOMPATIBLE`, uninstall the existing app first; it was signed with a different key.

#### Serve The APK On The LAN

Use the helper script to serve the release APK directory from this laptop:

```bash
cd chess-app
scripts/serve-android-apk.sh
```

The script binds to `0.0.0.0:8099` and serves:

```text
android/app/build/outputs/apk/release
```

Open this from an Android device on the same network:

```text
http://<laptop-lan-ip>:8099/
```

The signed sideload APK URL is:

```text
http://<laptop-lan-ip>:8099/app-release-debug-signed.apk
```

If the port is already in use:

```bash
lsof -nP -iTCP:8099 -sTCP:LISTEN
kill <pid>
```

#### iOS Release Install

The iOS project is:

```text
ios/App/App.xcodeproj
```

Use `App.xcodeproj`; this project does not currently use `App.xcworkspace`.

Check that connected or paired iPhone/iPad devices are visible:

```bash
xcrun devicectl list devices
```

The command prints device names, generated identifiers, state, and model. Do not commit real iPhone/iPad identifiers. In docs and scripts, use placeholders like `<iphone-device-id>` and `<ipad-device-id>`.

Build a signed Release app for physical devices:

```bash
cd chess-app
xcodebuild \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -destination generic/platform=iOS \
  -derivedDataPath ios/DerivedData-install-release \
  DEVELOPMENT_TEAM=<apple-team-id> \
  CODE_SIGN_STYLE=Automatic \
  build
```

The signed app is produced at:

```text
ios/DerivedData-install-release/Build/Products/Release-iphoneos/App.app
```

Install it on each visible iPhone or iPad:

```bash
xcrun devicectl device install app \
  --device <iphone-device-id> \
  ios/DerivedData-install-release/Build/Products/Release-iphoneos/App.app

xcrun devicectl device install app \
  --device <ipad-device-id> \
  ios/DerivedData-install-release/Build/Products/Release-iphoneos/App.app
```

The device must be registered for development and included in the selected Apple Development provisioning profile. If the unsigned Release build succeeds but the signed build or install fails, check the Apple team, bundle id `io.levelg.chess`, provisioning profile, certificate access in Keychain, and the device trust prompt.

If automatic signing fails because Xcode's preferred certificate is not in the installed profile, build with `CODE_SIGNING_ALLOWED=NO`, embed the profile, and sign with the certificate the profile contains. The exact commands are in `../BUILD-PROCEDURE.md` under “Device install when Xcode's preferred certificate is not in the profile”.

Archive for TestFlight or App Store distribution:

```bash
cd chess-app
xcodebuild \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -destination generic/platform=iOS \
  -archivePath "$PWD/ios/output/ChessTempo.xcarchive" \
  DEVELOPMENT_TEAM=<apple-team-id> \
  CODE_SIGN_STYLE=Automatic \
  archive

xcodebuild -exportArchive \
  -archivePath "$PWD/ios/output/ChessTempo.xcarchive" \
  -exportPath "$PWD/ios/output/export" \
  -exportOptionsPlist "$PWD/ios/export-options.plist"
```

Use `BUILD-PROCEDURE.md` in the repo root for the longer checklist and troubleshooting notes.

Route, browser, and engine regression tests:

```bash
npm run test:browser
```

### Unit and Integration Tests

The project uses **Vitest** with jsdom for fast unit and integration tests of the chess engine and library code.

```bash
npm run test:unit           # Run all unit + integration tests
npm run test:unit:coverage  # Run with coverage report
```

For lesson/content edits, run the catalogue integrity test alone:

```bash
PATH=/opt/homebrew/bin:$PATH npx vitest run tests/unit/theoryContent.test.ts
```

**Test suite** (206 tests across 13 files):

| Test File | Tests | Coverage Area |
|---|---|---|
| `tests/unit/types.test.ts` | 27 | Piece IDs, color helpers, `PIECE_TYPE`, `STRENGTH_MAP`, `RANKS`/`FILES` |
| `tests/unit/logic.test.ts` | 38 | Board initialization, move generation, attacks, check/mate/stalemate, castling, en passant, promotion, state cloning |
| `tests/unit/notation.test.ts` | 12 | FEN parsing/generation, PGN move extraction, UCI conversion |
| `tests/unit/pgn.test.ts` | 19 | PGN headers, comments/NAGs, SAN replay, castling, promotion, en passant |
| `tests/unit/auth.test.ts` | 16 | Token storage, auth status, native detection, remote/local URLs, session expiry |
| `tests/unit/localHistory.test.ts` | 11 | Local history persistence, CRUD operations, capacity limits |
| `tests/unit/pgnExport.test.ts` | 7 | Share sheet, browser download, native open, clipboard and textarea fallbacks |
| `tests/unit/theory.test.ts` | 10 | Lesson catalogue, category ordering and position counters |
| `tests/unit/theoryBoard.test.ts` | 34 | FEN/SAN/UCI resolution, castling, en passant, promotion, progress math, board arrows |
| `tests/unit/theoryContent.test.ts` | 11 | Every bundled lesson: legal FENs and answers, exercise lines, annotation squares |
| `tests/unit/engines.test.ts` | 5 | Engine names/URLs, Stockfish and Patricia 500–2400 ladders, Patricia Skill_Level mapping |
| `tests/unit/patriciaEngine.test.ts` | 6 | Main-thread Patricia factory, command queue, deferred commands, errors, termination |
| `tests/integration/gameflow.test.ts` | 10 | Full game flows (Italian Game, Scholar's Mate, Fool's Mate), FEN round-trips, en passant, promotion, castling |

**Coverage summary**:

| Module | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| `engine/types.ts` | 100% | 100% | 100% | 100% |
| `engine/logic.ts` | 97.4% | 96.3% | 94.1% | 99.5% |
| `engine/notation.ts` | 100% | 93.3% | 100% | 100% |
| `engine/pgn.ts` | 91.9% | 89.2% | 100% | 97.8% |
| `lib/auth.ts` | 100% | 95.0% | 100% | 100% |
| `lib/localHistory.ts` | 100% | 100% | 100% | 100% |
| `lib/patriciaEngine.ts` | 76.2% | 55.0% | 70.0% | 82.7% |
| `lib/pgnExport.ts` | 95.7% | 100% | 71.4% | 100% |
| `lib/theoryBoard.ts` | 94.2% | 86.7% | 97.1% | 96.3% |
| **Total** | **94.6%** | **90.9%** | **91.9%** | **97.3%** |

Focused test files:

- `tests/chess-rules.spec.ts` validates legal move generation, en passant, stale castling rights guards, matching rook requirements, and white/black kingside castling from real opening sequences.
- `tests/pgn-replay.spec.ts` validates PGN header parsing, comment/NAG/variation stripping, SAN castling replay, castling rights updates, and en passant replay context.
- `tests/offline-routes.spec.ts` validates offline-capable local routes, protected online routes, authenticated lobby rendering, and deep-link/refresh behavior.
- `tests/stockfish.spec.ts` validates the bundled Stockfish 19 worker UCI flow, bestmove behavior, low-Elo random legal move configuration, and Patricia 5.1 readiness.
- `tests/official-games.spec.ts` is the official engine-play check: six-move London System as human White and six-move Caro-Kann as human Black against both engines. It uses `chess.js` to answer checks/captures with a deterministic legal move and asserts the engine’s `id name`.
- `tests/engine-colors.spec.ts`, `tests/engine-selector.spec.ts`, and `tests/patricia-play.spec.ts` cover both colors, engine switching, identity, and three consecutive replies.
- `tests/patricia-lifecycle.spec.ts` plays eight consecutive New Game sessions and several engine switches to exercise the Patricia WASM memory lifecycle.

Official engine-play command:

```bash
PATH=/opt/homebrew/bin:$PATH npx playwright test tests/official-games.spec.ts
```

Run only the rule and PGN replay coverage:

```bash
npm run test:browser -- tests/chess-rules.spec.ts tests/pgn-replay.spec.ts
```

Run the route suite against the production frontend served by Docker Compose:

```bash
PLAYWRIGHT_BASE_URL=http://localhost:3001 npm run test:browser -- tests/offline-routes.spec.ts
```

The external route mode uses the live Compose backend for auth and catches production-only routing failures, including `/lobby` rendering the Home page after clicking Online Multiplayer.

Android debug build:

```bash
cd android
JAVA_HOME="$HOME/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew :app:assembleDebug
```

The debug APK is emitted at `android/app/build/outputs/apk/debug/app-debug.apk`.

Install it on a connected Android device with USB debugging:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

For real iPhone/iPad installation, open `ios/App/App.xcodeproj` in Xcode, select a signing team for bundle id `io.levelg.chess`, connect the device, and run the `App` scheme. Simulator builds can run from CLI, but physical device installs need Apple signing.

Check that connected or paired iPhone/iPad devices are visible before building or installing:

```bash
xcrun devicectl list devices
```

Emulator prerequisites:

- Android: create an AVD in Android Studio Device Manager. The command `~/Library/Android/sdk/emulator/emulator -list-avds` should list it before CLI emulator tests can run.
- iOS: install an iOS simulator runtime in Xcode Settings > Platforms. The generated Xcode scheme is `App`, but simulator builds need an installed runtime/destination.

## Docker

```bash
docker build -t chess-app .
```

The frontend image is a multi-stage build: Node builds the Vite bundle, then Nginx serves static assets and proxies `/api` and `/ws`.
