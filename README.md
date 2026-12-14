# Chess Tempo

A full-featured chess application with online multiplayer, Stockfish engine integration, rated game history, and user accounts.

## Screenshots

### Home — Choose Your Game Mode

![Home](images/ChessApp01-home.png)

### vs Stockfish

![vs Stockfish](images/ChessApp02-vsStockfish.png)

### Lobby with Chat

![Lobby Chat](images/ChessApp03-lobby-chat.png)

### Online Multiplayer

![Online Game](images/ChessApp04-OnlineGame.png)

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│  Browser (User A)         Browser (User B)                          │
│  ┌──────────────────┐     ┌──────────────────┐                      │
│  │ React Frontend   │     │ React Frontend   │                      │
│  │ (Vite dev /      │     │ (Vite dev /      │                      │
│  │  nginx prod)     │     │  nginx prod)     │                      │
│  └──────┬───────────┘     └──────┬───────────┘                      │
│         │ WebSocket (ws)         │ WebSocket (ws)                   │
│         └──────────┬─────────────┘                                  │
│                    ▼                                                │
│  ┌───────────────────────────────────────┐                          │
│  │  Backend API + WebSocket Server Pods  │                          │
│  │  (Node.js + Express + ws)             │                          │
│  │  - REST: auth, profiles, history      │                          │
│  │  - WS:  moves, lobby, heartbeats      │                          │
│  └───────────────┬──────────────┬────────┘                          │
│                  │              │                                   │
│  ┌───────────────▼────────┐  ┌──▼─────────────────┐                 │
│  │ Redis 8                │  │ PostgreSQL 18      │                 │
│  │ - lobby presence       │  │ - users, sessions  │                 │
│  │ - pod routing/pubsub   │  │ - games, moves     │                 │
│  │ - room coordination    │  │ - game_history     │                 │
│  │ - lobby chat pub/sub   │  │                    │                 │
│  └────────────────────────┘  └────────────────────┘                 │
│                                                                     │
│  Durable game records remain in PostgreSQL; realtime fanout and     │
│  ephemeral online state are coordinated through Redis.              │
└─────────────────────────────────────────────────────────────────────┘
```

## Architecture Components

### Frontend Runtime

- **SPA shell**: `chess-app/src/App.tsx` owns authenticated routing, top navigation, and the shared `GameWebSocketProvider`.
- **Auth state**: `chess-app/src/context/AuthContext.tsx` loads the stored JWT user, refreshes `/api/users/me`, and exposes profile updates to the UI.
- **API client**: `chess-app/src/lib/api.ts` wraps REST calls, attaches access tokens, refreshes expired tokens, records Stockfish games, and fetches Elo/history data.
- **WebSocket client**: `chess-app/src/context/GameWebSocketContext.tsx` maintains the online game session, lobby state, lobby chat messages, draw offers, move sync, and game-over events.
- **Local engine hook**: `chess-app/src/hooks/useChessGame.ts` is the source of truth for local board behavior, Stockfish turns, legal move guards, SAN generation, clocks, sounds, and local Stockfish result recording.
- **Chess engines**: `chess-app/public/engines/stockfish/` contains Stockfish 19 Lite single-threaded (`stockfish-19-lite-single.js` + `.wasm`), used on web and iOS. `chess-app/public/engines/patricia/5.1-single-3/` contains Patricia 5.1 as a custom single-threaded WASM build (`engine.js` + `patricia-single.wasm`), selectable on web and iOS. Stockfish 19 is the default.
- **Board UI**: `Board.tsx` and `Square.tsx` render selected squares, legal targets, last move, check/checkmate clues, flipped orientation, coordinates, and text-rendered chess symbols for mobile compatibility.
- **Study mode**: `PGNLoader.tsx` and `engine/pgn.ts` parse PGN, replay moves through legal source-square resolution, and expose move-by-move navigation.
- **Theory School**: `src/data/theory/lessons/*.json` holds 68 bundled lessons (1,320 positions); `src/data/index.ts` auto-discovers and sorts them. `Learn.tsx`, `LessonsList.tsx`, `TheoryLesson.tsx`, and `ExerciseBoard.tsx` render the dashboard, lesson board, scored exercises, hints, and solution arrows.
- **Lesson board engine**: `src/lib/theoryBoard.ts` parses lesson FENs, resolves expected moves written in SAN or UCI, applies castling/en passant/promotion correctly, and computes resume/progress state. `BoardAnnotations.tsx` draws plan arrows and key-square highlights.
- **Theory content guide**: see `docs/THEORY-SCHOOL.md` for the JSON schema, authoring workflow, validation scripts, progress semantics, and deployment/seed steps.
- **Engine options**: see `docs/ENGINE-OPTIONS.md` for the Stockfish 19 upgrade paths and single-file/WASM alternatives.
- **History/profile**: `GameHistory.tsx` shows the last 50 rated games and last-10 Stockfish performance; `Profile.tsx` shows the current Elo summary.

### Browser And Database Boundary

- The browser never connects to the database directly and does not contain database credentials, connection strings, SQL, or database client libraries.
- Frontend data access goes through the same-origin HTTP API under `/api/...` and realtime game traffic goes through `/ws`.
- The backend is the only runtime that knows which database is used. It owns `DATABASE_URL`, validates requests, executes database queries, and returns API/WebSocket responses to the browser.
- This keeps the browser independent of the storage implementation: the frontend does not know or care whether the backend uses PostgreSQL or a different database behind the API.

### Backend Runtime

- **HTTP server**: `backend/src/server.ts` wires Express middleware, REST routes, health checks, and the WebSocket server onto the same HTTP server.
- **Auth routes/services**: `routes/auth.ts`, `routes/user.ts`, and `services/userService.ts` handle registration, login, JWT refresh/logout, profile reads, and profile updates.
- **Game history service**: `services/gameHistoryService.ts` records rated Stockfish and multiplayer results, updates user Elo totals, and returns last-50 history plus aggregate stats.
- **Elo engine**: `engine/elo.ts` implements expected score, K-factor, rating deltas, rating caps, and performance rating from recent rated games.
- **Server chess engine**: `engine/logic.ts` and `engine/notation.ts` validate online moves and generate FEN/SAN from legal board state.
- **Redis coordination**: `ws/server.ts` stores lobby presence and player-to-room ownership in Redis, and uses Redis pub/sub to route WebSocket messages between backend pods.
- **Game rooms**: `ws/rooms.ts` owns live game state, clocks, legal move enforcement, draw/resign/checkmate/stalemate handling, SAN move persistence, game-over broadcasts, and multiplayer history recording on the backend pod that owns the game.
- **WebSocket server**: `ws/server.ts` authenticates socket clients, routes lobby/game messages across pods, reconnects players, and sends heartbeats.

### Data Model

- **`users`**: credentials, display profile, avatar, Elo rating, and aggregate win/loss/draw counters.
- **`user_sessions`**: hashed refresh tokens and expiration dates.
- **`games`**: multiplayer and Stockfish game records, player ids, status, result, clocks, and finish time.
- **`moves`**: online move records with move number, UCI, SAN, and side to move.
- **`game_history`**: per-user rated results with opponent, opponent Elo, player color, Elo before/after, Elo delta, performance Elo, move count, and duration.

### Deployment Topology

- **Docker Compose** runs `postgres`, `redis`, `backend`, and `chess`; each frontend Nginx container is stateless and proxies `/api` and `/ws` to the backend service.
- **OpenShift** uses Docker build objects under `k8s/openshift/`, deployments under `k8s/03-backend.yml` and `k8s/04-frontend.yml`, persistent StatefulSets for Postgres and Redis, and an edge-terminated frontend Route.
- **Replica policy** runs multiple frontend pods and multiple backend pods. Backend pods coordinate lobby state, player room ownership, and cross-pod WebSocket fanout through Redis while durable records stay in PostgreSQL.

## Runtime Flows

- **Stockfish game result**: local hook detects a completed Stockfish game, determines human result and Stockfish Elo, posts `/api/users/me/history/stockfish`, then refreshes the user profile so the top bar and profile Elo update.
- **Stockfish retract**: human players can retract their latest move against Stockfish up to 3 times per game. Any Stockfish game where a retract is used is treated as unrated and is not posted to ELO history.
- **Engine strength control**: the UI exposes 500-2400 strength levels in 100-point increments for both engines. Stockfish 19 advertises native `UCI_Elo` from 1320 upward; lower levels use shallow searches, MultiPV candidate selection, and a tapered random legal move chance (45% at 500 Elo down to 8% at 1300). Patricia uses its native `Skill_Level` 1-16 ladder plus depth/movetime caps.
- **Engine selector and identity**: both engines are selectable in Settings on web and iOS. Stockfish 19 is the default. Settings shows the engine’s own `id name` response, so the running engine is verifiable rather than inferred from the dropdown.
- **Multiplayer move**: client sends UCI over WebSocket, backend validates the source piece and legal move, applies the move on cloned server state, persists SAN, broadcasts state, and rejects illegal moves.
- **Multiplayer game finish**: room end states update `games`, record a rated `game_history` row for each player, broadcast `game_over`, and leave the final state available to clients.
- **PGN replay**: the PGN loader strips headers/comments/NAGs, resolves each SAN move against legal moves from replay state, applies the move, and keeps FEN-related context such as castling and en passant current.
- **Responsive board rendering**: CSS breakpoints keep desktop sidebars, collapse tablet panels under the board, and use a full-width phone board with text chess symbols to avoid mobile emoji pawn substitution.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, TypeScript, Vite 8, react-router-dom |
| **Backend** | Node.js 26, Express 5, TypeScript, `ws` (WebSocket) |
| **Database** | PostgreSQL 18 |
| **Realtime Coordination** | Redis 8 |
| **Chess Engine** | Stockfish 19 Lite single-threaded and Patricia 5.1 single-threaded WASM (web + iOS) |
| **Containerization** | Docker, Docker Compose, Nginx (frontend proxy) |
| **Auth** | JWT (access + refresh tokens), bcrypt |
| **Mobile Shells** | Capacitor 9 Android WebView / iOS WKWebView with bundled offline app assets |

## Game Modes

- **Single Player** — defaults to Human playing White vs Stockfish
- **vs Stockfish** — choose Human as White or Black vs Stockfish engine
- **Local Human vs Human** — available from the game-mode dropdown on the local board
- **Online Multiplayer** — Real-time Human vs Human with lobby, matchmaking, and move sync
- **Theory School** — 68 interactive lessons and 1,320 positions with plan arrows, key-square highlights, hints, solutions, and scored exercises
- **PGN Study** — Load and replay games from PGN files

## Mobile Apps

The project includes Capacitor native shells under `chess-app/android/` and `chess-app/ios/`.

- Android phones/tablets run the app in Android System WebView, which is Chrome-backed on normal Android devices.
- iPhone/iPad runs the same app in WKWebView, because iOS does not allow third-party browser engines inside native apps.
- Both shells bundle the web app for offline play. Local Human-vs-Human, Human-vs-Stockfish, and PGN study work without reaching the home server.
- Server-backed features still use `https://chess-chess-project.apps.ocp-think.levelg.io` for login, profile/history sync, lobby, online games, and WebSockets.
- Devices must be on a network that can resolve and reach that route for online features. The route can stay private to your home network; the app does not make it public.
- In the native apps only, the last logged-in account remains available for offline local play when the server is unreachable. Browser sessions continue to validate against the server.
- The login and register screens include a Continue offline path back to the local app shell.
- Completed local Stockfish games are saved on-device first and synced to rated server history when the account is logged in and the server is reachable.

Mobile screenshots:

| iPhone local settings | iPad local settings | Android local settings |
| --- | --- | --- |
| <img src="docs/screenshots/ios-iphone-local-settings.png" alt="iPhone local game settings" width="260"> | <img src="docs/screenshots/ios-ipad-home.png" alt="iPad local game settings" width="360"> | <img src="docs/screenshots/android-local-settings.png" alt="Android local game settings" width="260"> |

Mobile workflow:

```bash
cd chess-app
npm run cap:sync
npm run cap:open:android
npm run cap:open:ios
```

Native release deployment:

The iOS and Android apps are Capacitor shells around the same Vite build. Every native release starts by rebuilding and syncing the frontend:

```bash
cd chess-app
npm install
npm run build
npx cap sync
```

This writes the production web bundle to `chess-app/dist`, then copies it into:

- `chess-app/android/app/src/main/assets/public`
- `chess-app/ios/App/App/public`

Run this after any frontend, public asset, route, CSS, Stockfish, or Capacitor config change. If the native app shows old UI, this is the first thing to re-run.

Android release build:

```bash
cd chess-app/android
./gradlew :app:assembleRelease
./gradlew :app:bundleRelease
```

Outputs:

- APK: `chess-app/android/app/build/outputs/apk/release/app-release-unsigned.apk`
- Play Store bundle: `chess-app/android/app/build/outputs/bundle/release/app-release.aab`

For local Android sideload testing, sign the release APK with a local test key:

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

The debug-key signed APK is for local sideload testing only. For Play Store or long-term distribution, use a real release keystore and keep the keystore/passwords outside git.

To serve the Android APK from this laptop on the local network:

```bash
cd chess-app
scripts/serve-android-apk.sh
```

The script binds to `0.0.0.0:8099` and serves `chess-app/android/app/build/outputs/apk/release`. Open this from an Android device on the same network:

```text
http://<laptop-lan-ip>:8099/
```

The useful sideload URL is:

```text
http://<laptop-lan-ip>:8099/app-release-debug-signed.apk
```

If port `8099` is already occupied, find and stop the old listener before starting the script:

```bash
lsof -nP -iTCP:8099 -sTCP:LISTEN
kill <pid>
```

iOS release build and install:

The iOS project is `chess-app/ios/App/App.xcodeproj`. There is no CocoaPods workspace in the current project, so use `-project`, not `-workspace`.

First confirm the devices are visible to Xcode:

```bash
xcrun devicectl list devices
```

The output shows names, hostnames, generated device identifiers, state, and model. Do not commit or publish real device identifiers; use placeholders such as `<iphone-device-id>` and `<ipad-device-id>` in docs and scripts.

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

The signed app is written to:

```text
chess-app/ios/DerivedData-install-release/Build/Products/Release-iphoneos/App.app
```

Install that Release build on each paired iPhone or iPad:

```bash
xcrun devicectl device install app \
  --device <iphone-device-id> \
  ios/DerivedData-install-release/Build/Products/Release-iphoneos/App.app

xcrun devicectl device install app \
  --device <ipad-device-id> \
  ios/DerivedData-install-release/Build/Products/Release-iphoneos/App.app
```

The install succeeds only if the Apple Development signing profile includes the target device. If the build succeeds but install fails, check the Apple team, provisioning profile, trusted developer state on the device, and whether the device is registered for development.

For TestFlight or App Store distribution, archive and export instead of installing `App.app` directly:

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

See `BUILD-PROCEDURE.md` for the longer release checklist and troubleshooting matrix.

Testing/build notes:

- Android Studio is required for emulator/device testing. The debug APK builds with Android Studio's bundled JBR:

  ```bash
  cd chess-app/android
  JAVA_HOME="$HOME/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew :app:assembleDebug
  ```

- The debug APK is written to `chess-app/android/app/build/outputs/apk/debug/app-debug.apk`.
- A connected Android device with USB debugging can install the same debug APK:

  ```bash
  adb install -r chess-app/android/app/build/outputs/apk/debug/app-debug.apk
  ```

- Create at least one phone/tablet AVD in Android Studio Device Manager before running emulator tests. `emulator -list-avds` should print the AVD name.
- Xcode is required for iPhone/iPad builds. Install an iOS simulator runtime in Xcode Settings > Platforms before simulator builds; without a runtime, `xcodebuild` reports no destinations. Real iPhone/iPad installation requires opening `chess-app/ios/App/App.xcodeproj`, selecting a signing team for bundle id `io.levelg.chess`, then running the `App` scheme on the connected device.
- To confirm that real iPhone/iPad devices are visible to Xcode before building or installing, run:

  ```bash
  xcrun devicectl list devices
  ```

## User Features

- **Account System** — Registration, login, JWT authentication, profile management
- **Avatar Selection** — 12 chess-themed avatars (6 pieces × 2 styles)
- **ELO Rating** — Automatic ELO calculation after Stockfish and multiplayer games (K-factor: 32 for new players, 24 for established, 16 for 2000+)
- **Game History** — Last 50 rated games, rating deltas, opponent rating, color, moves, and duration
- **Stockfish Performance** — Last 10 Stockfish games contribute a performance rating using Stockfish's selected ELO
- **Profile Page** — View and edit display name, avatar, and ELO stats
- **Lobby Chat** — Realtime text chat with emoji picker for users waiting in the lobby; messages auto-expire after 10 minutes, delivered across pods via Redis pub/sub
- **Responsive Layouts** — Desktop, tablet, and phone layouts for the board, clocks, panels, and history views

## Project Structure

```
chess-project/
├── chess-app/                 # React frontend
│   ├── src/
│   │   ├── components/        # React components
│   │   │   ├── Board.tsx      # Chess board with square interaction
│   │   │   ├── BoardAnnotations.tsx # Plan arrows and key-square highlights
│   │   │   ├── Clock.tsx      # Chess clock display
│   │   │   ├── ExerciseBoard.tsx # Scored Theory School exercises
│   │   │   ├── GameHistory.tsx # Last 50 games and Stockfish performance
│   │   │   ├── Learn.tsx      # Theory School dashboard
│   │   │   ├── LessonsList.tsx # Searchable/filterable lesson catalogue
│   │   │   ├── TheoryLesson.tsx # Lesson board, aids, hints, navigation
│   │   │   ├── Lobby.tsx      # Online lobby with matchmaking and realtime chat (emoji picker, 10-min expiry)
│   │   │   ├── LocalGame.tsx  # Local/Stockfish game view
│   │   │   ├── OnlineGame.tsx # Online multiplayer game view
│   │   │   ├── PGNLoader.tsx  # PGN file/game loader
│   │   │   ├── Profile.tsx    # User profile with ELO stats
│   │   │   ├── Settings.tsx   # Game settings
│   │   │   └── ...
│   │   ├── context/           # React contexts (Auth, WebSocket, Theory)
│   │   ├── data/
│   │   │   ├── index.ts       # Lesson auto-discovery, sorting, counters
│   │   │   └── theory/        # Lesson types and 68 JSON lessons
│   │   ├── engine/            # Chess logic (types, logic, notation, PGN)
│   │   ├── hooks/             # Custom hooks (useChessGame)
│   │   ├── lib/               # API client, auth, PGN export, theoryBoard
│   │   └── App.tsx            # Main app with routing
│   ├── public/
│   │   ├── avatars/           # Chess piece SVG avatars
│   │   └── engines/          # Stockfish 19 and Patricia 5.1 WASM assets
│   └── Dockerfile             # Multi-stage build (node → nginx)
│
├── backend/                   # Node.js backend
│   ├── src/
│   │   ├── db/                # PostgreSQL connection, migrations
│   │   ├── engine/            # Server-side chess logic (move validation)
│   │   ├── middleware/        # Auth, validation
│   │   ├── routes/            # REST API routes (auth, users)
│   │   ├── services/          # Business logic (users, game history, ELO)
│   │   ├── ws/                # WebSocket server (lobby, rooms, heartbeats)
│   │   └── server.ts          # Express app + WebSocket attachment
│   └── Dockerfile             # Multi-stage build (node → node)
│
├── docker-compose.yml         # Orchestration (postgres, redis, backend, chess)
├── docs/                      # Theory authoring, engine options, mobile screenshots
└── k8s/                       # Kubernetes/OpenShift manifests and build configs
```

## Docker Services

| Service | Image | Port | Description |
|---------|-------|------|-------------|
| `chess` | nginx:alpine | 3001:80 | Frontend SPA + API/WS proxy (BACKEND_HOST env) |
| `backend` | node:26-alpine | 3000 | REST API + WebSocket server |
| `postgres` | postgres:18-alpine | 5432 | PostgreSQL database |
| `redis` | redis:8-alpine | 6379 | Realtime lobby and WebSocket coordination |

## OpenShift Deployment

All Kubernetes manifests live in `k8s/`. They target OpenShift with the `px-csi-db` StorageClass for Postgres persistence.

### Prerequisites

- `oc` CLI logged into your OpenShift cluster
- Portworx CSI driver installed (`px-csi-db` StorageClass available)
- Docker images built and pushed to your OpenShift image registry (or accessible)

### One-command deploy

```bash
oc apply -f k8s/00-namespace.yml
oc apply -f k8s/01-secret.yml
oc apply -f k8s/02-postgres.yml
oc apply -f k8s/06-redis.yml
oc apply -f k8s/03-backend.yml
oc apply -f k8s/04-frontend.yml
```

### Post-deploy steps

```bash
# Grant anyuid SCC to the default service account so Postgres can run as non-root
oc adm policy add-scc-to-user anyuid -z default -n chess-project

# Wait for Postgres to be ready (it needs time to initialize)
oc wait --for=condition=ready pod -l app=postgres -n chess-project --timeout=120s

# Apply the database schema
oc exec -n chess-project statefulset/postgres -- sh -c "psql -U chess -d chess -f /app/init-db.sql" \
  < backend/init-db.sql

# (or copy the file into the pod first)
oc cp backend/init-db.sql chess-project/postgres-0:/tmp/init-db.sql
oc exec -n chess-project pod/postgres-0 -- psql -U chess -d chess -f /tmp/init-db.sql
```

### Update secrets before production

Edit `k8s/01-secret.yml` and replace the placeholder values:

- `jwt-secret` / `jwt-refresh-secret` — generate strong random strings
- `cors-origin` — set to your OpenShift frontend route (e.g. `https://chess-chess-project.apps.cluster.example.com`)

### Access the app

After deploying, the OpenShift Route exposes the frontend:

```bash
oc get route chess -n chess-project -o jsonpath='{.spec.host}'
```

### Image management

Build and push images to your OpenShift registry:

```bash
# Login to OpenShift registry
oc registry login

# Build with oc new-build or docker
docker build -t <registry>/<project>/chess-project-backend:latest ./backend
docker build -t <registry>/<project>/chess-project-chess:latest ./chess-app

docker push <registry>/<project>/chess-project-backend:latest
docker push <registry>/<project>/chess-project-chess:latest

# The frontend container uses BACKEND_HOST env var to find the backend.
# In OCP it defaults to "backend.chess-project.svc.cluster.local" (set in k8s/04-frontend.yml).
# For local docker-compose it defaults to "backend".

# Then update image references in k8s/03-backend.yml and k8s/04-frontend.yml
# and re-apply:
oc apply -f k8s/03-backend.yml -f k8s/04-frontend.yml -n chess-project
```

### Updating The Live Chess Platform

The live platform is in project `chess-project`:

- BuildConfigs `backend` and `chess` pull `https://github.com/calvarado2004/chess-project.git` (`main`) with `contextDir` `backend` and `chess-app`.
- Deployments `backend` and `chess` run two replicas each; the Route is `https://chess-chess-project.apps.ocp-think.levelg.io`.
- PostgreSQL is `statefulset/postgres`; Redis is `statefulset/redis` (currently Redis 8).

If the change is committed and pushed to `origin/main`, trigger the Git builds:

```bash
oc start-build backend -n chess-project --follow
oc start-build chess -n chess-project --follow
```

To deploy an uncommitted local tree, build a **binary archive whose root contains the context directory**. The BuildConfig still applies `contextDir`, so a zip made from inside `backend/` will fail with `provided context directory does not exist: backend`.

```bash
cd /Users/carlos/chess-project
zip -qr /tmp/chess-backend-context.zip backend \
  -x "backend/node_modules/*" "backend/dist/*" "backend/.git/*"
zip -qr /tmp/chess-app-context.zip chess-app \
  -x "chess-app/node_modules/*" "chess-app/dist/*" "chess-app/ios/*" \
     "chess-app/android/*" "chess-app/.git/*"

oc start-build backend -n chess-project --from-archive=/tmp/chess-backend-context.zip --follow
oc start-build chess -n chess-project --from-archive=/tmp/chess-app-context.zip --follow
```

A completed ImageStream build does **not** update the Deployment automatically. Point each Deployment at the new tag, restart it, and wait:

```bash
oc set image deployment/backend backend=image-registry.openshift-image-registry.svc:5000/chess-project/backend:latest -n chess-project
oc set image deployment/chess chess=image-registry.openshift-image-registry.svc:5000/chess-project/chess:latest -n chess-project
oc rollout restart deployment/backend deployment/chess -n chess-project
oc rollout status deployment/backend -n chess-project --timeout=180s
oc rollout status deployment/chess -n chess-project --timeout=180s
```

Lesson content lives in PostgreSQL as well as the frontend bundle. After deploying a new backend image, reseed the lesson table:

```bash
oc exec -n chess-project deploy/backend -- node dist/db/seed-theory.js
```

Verify the live app and API:

```bash
curl -fsS https://chess-chess-project.apps.ocp-think.levelg.io/ >/dev/null
curl -fsS https://chess-chess-project.apps.ocp-think.levelg.io/api/theory/lessons \
  | python3 -c 'import sys,json; print(len(json.load(sys.stdin)))'
oc exec -n chess-project deploy/backend -- wget -qO- http://localhost:3000/health
```

If a new frontend JS hash appears in `dist/index.html`, confirm the Route serves that hash before debugging cache issues.

### Manifest overview

| File | Resources |
|------|-----------|
| `00-namespace.yml` | Namespace `chess-project` |
| `01-secret.yml` | Secret with DB creds, JWT secrets, CORS origin |
| `02-postgres.yml` | PVC (5Gi, `px-csi-db`), headless Service, StatefulSet |
| `06-redis.yml` | PVC (1Gi, `px-csi-db`), headless Service, StatefulSet for Redis append-only realtime coordination |
| `03-backend.yml` | Service (HTTP + WS ports) + Deployment (2 replicas, REDIS_URL env, spread constraints, PDB, HPA, `imagePullPolicy: Always`) |
| `04-frontend.yml` | Service + Deployment (2 stateless frontend replicas, BACKEND_HOST env, `imagePullPolicy: Always`) + OpenShift Route (TLS edge termination) |

## Quick Start

```bash
# Start all services
docker compose up --build

# Access the app
open http://localhost:3001
```

## Backend Engine And Lobby Tests

The backend engine tests cover the assumptions used by online multiplayer move validation:

- legal white and black kingside castling from real opening sequences;
- rejecting castling when the king would cross an attacked square;
- clearing castling rights when a rook is captured on its starting square.

Run the backend engine tests locally:

```bash
cd backend
npx tsx --test tests/engine-castling.test.ts
```

Run all backend TypeScript compile checks:

```bash
cd backend
npm run build
```

### Lobby Integration Test

The backend has a formal WebSocket integration test for the scaled lobby path:

- two authenticated WebSocket clients connect through configurable endpoints;
- one client creates a lobby game and the other observes it through lobby state;
- the second client joins the game;
- a move is sent and verified on both clients, including opponent-only fanout.

Run it against Docker Compose after starting Redis and at least two backend replicas:

```bash
docker compose up --build -d --scale backend=2
cd backend
npm run test:integration
```

By default the test connects both clients through the frontend proxy at `ws://localhost:3001/ws`, which exercises the public Compose route. To target explicit endpoints, set `WS_URL_A` and `WS_URL_B`:

```bash
WS_URL_A=ws://localhost:3001/ws WS_URL_B=ws://localhost:3001/ws npm run test:integration
```

## Frontend Unit And Coverage Tests

Vitest covers the chess engine, auth, local history, PGN export, lesson-board logic, and catalogue integrity:

```bash
cd chess-app
PATH=/opt/homebrew/bin:$PATH npm run test:unit:coverage
```

Current suite: **206 tests across 13 files**, with **94.6% statements / 90.9% branches / 91.9% functions / 97.3% lines**.

The catalogue test (`tests/unit/theoryContent.test.ts`) re-validates every bundled lesson FEN, expected move, exercise line, and annotation square. The full lesson JSON schema and authoring workflow are in `docs/THEORY-SCHOOL.md`.

Backend unit tests: **165 tests** via `cd backend && npm test`. Integration tests (`tests/*.integration.ts`) require a running database/Redis and are run separately with `npm run test:integration`.

## Frontend Browser And Engine Tests

Browser tests cover offline route access, protected online route redirects, authenticated lobby rendering, the Online Multiplayer home card, deep-link/refresh behavior, chess rules, en passant, castling guards, legal castling from real game sequences, PGN parsing/replay assumptions, Stockfish 19, and Patricia 5.1 engine flows.

The focused engine/browser tests include:

- `tests/chess-rules.spec.ts`: legal move generation, en passant, castling guards, and white/black castling from real game sequences with FEN assertions.
- `tests/pgn-replay.spec.ts`: PGN headers, comments, NAGs, variations, legal SAN castling replay, and en passant replay.
- `tests/stockfish.spec.ts`: Stockfish 19 worker UCI readiness and bestmove behavior across a known line, plus Patricia 5.1 readiness.
- `tests/official-games.spec.ts`: six-move London System (human White) and six-move Caro-Kann (human Black) against both engines, with deterministic legal replies when a check makes the book move illegal.
- `tests/engine-colors.spec.ts`: both engines as White and Black, including engine switching.
- `tests/engine-selector.spec.ts` and `tests/patricia-play.spec.ts`: selector, engine identity, and three-move reply checks for both engines.
- `tests/patricia-lifecycle.spec.ts`: repeated New Game sessions and engine switching under Patricia, guarding the WASM memory lifecycle.
- `tests/offline-routes.spec.ts`: offline-capable routes, protected online routes, authenticated lobby rendering, and deep-link refresh behavior.

```bash
cd chess-app
npm run test:browser
```

To run the same route coverage against a built frontend, start Docker Compose and set `PLAYWRIGHT_BASE_URL`:

```bash
docker compose up -d --build
cd chess-app
PLAYWRIGHT_BASE_URL=http://localhost:3001 npm run test:browser -- tests/offline-routes.spec.ts
```

This production-route check catches regressions where the browser URL changes to `/lobby` but the SPA shell renders the Home page instead of the Lobby.

## Development

```bash
# Frontend (Vite dev server with HMR)
cd chess-app
npm run dev

# Backend (tsx watch for hot reload)
cd backend
npm run dev

# Database (PostgreSQL via Docker)
docker compose up postgres

# Realtime coordination (Redis via Docker)
docker compose up redis
```

## API Endpoints

### Authentication
- `POST /api/auth/register` — Create account
- `POST /api/auth/login` — Login, receive JWT tokens
- `POST /api/auth/refresh` — Refresh access token
- `POST /api/auth/logout` — Revoke refresh token

### User Profile
- `GET /api/users/me` — Current user profile (with ELO stats)
- `PATCH /api/users/me` — Update display name and/or avatar
- `GET /api/users/me/elo` — ELO statistics and performance rating
- `GET /api/users/me/history?limit=50` — Rated game history (last 50 games)
- `POST /api/users/me/history/stockfish` — Record a completed local Stockfish game
- `GET /api/users/:id` — Public profile

### Theory School
- `GET /api/theory/categories` — Lesson categories
- `GET /api/theory/lessons` — Lesson summaries from `theory_lessons`
- `GET /api/theory/lessons/:id` — Full lesson JSON
- `POST /api/theory/progress` — Upsert progress for one lesson (authenticated)
- `GET /api/theory/progress` — All progress rows for the current user (authenticated)

The frontend bundles lesson content, so the lesson endpoints are metadata/API surfaces; progress rows join to `theory_lessons`, which must be seeded after a content deploy.

## WebSocket Protocol

| Direction | Type | Description |
|-----------|------|-------------|
| Client → Server | `auth` | Send JWT token on connect |
| Client → Server | `lobby_join` / `lobby_leave` | Enter/exit waiting lobby |
| Client → Server | `lobby_chat` | Send a chat message to all lobby users (supports emoji, max 500 chars) |
| Client → Server | `game_create` / `game_join` | Create/join a game |
| Client → Server | `move` | Send chess move (UCI format) |
| Client → Server | `resign` / `draw_offer` / `draw_accept` / `draw_decline` | Game actions |
| Server → Client | `lobby_state` | List of waiting players |
| Server → Client | `lobby_chat` | Chat message from a lobby user (includes sender, timestamp; auto-expired after 10 min) |
| Server → Client | `game_state` | Board state, clocks, turn |
| Server → Client | `opponent_move` | Other player's move |
| Server → Client | `game_over` | Game finished with result |
| Server → Client | `error` | Error message |

## ELO System

- **Starting Rating**: 1200
- **K-Factor**: 32 (first 30 games), 24 (established), 16 (2000+)
- **Performance Rating**: Calculated from the last 10 rated games, with Stockfish games using the selected Stockfish ELO
- **Auto-Tracking**: ELO updates automatically after Stockfish games and completed multiplayer games
- **Stats Tracked**: Wins, losses, draws, win rate, average performance rating

## Recent Gameplay Fixes

- Online board selection now follows the local board logic so selecting a piece does not shift or mutate pieces.
- Illegal online moves are rejected by the server and by the client-side legal move guard.
- Multiplayer check and checkmate clues match the local board.
- Multiplayer move, capture, check, checkmate, stalemate, promotion, and illegal-move audio matches local play.
- Multiplayer games require a draw offer, accepted draw, resignation, timeout, stalemate, or checkmate to finish.
- Draw offers notify the opponent with accept/reject actions.
- Boards flip for the player perspective when playing Black.
- Stockfish solo levels run from 500 ELO to 2400 ELO in 100-point increments.
- Stockfish 19 native `UCI_Elo` limiting is used from 1320 upward; lower UI levels use shallow searches, nearby MultiPV candidates, and tapered legal random moves from 45% at 500 Elo to 8% at 1300 Elo. Patricia uses `Skill_Level` 1-16 for the same 500-2400 range.
- PGN replay now resolves legal source squares correctly, including pawn moves such as `d4`.
- Local and multiplayer PGN move history uses legal SAN generation with captures, castling, promotion, checks, checkmate, and disambiguation.
- Mobile piece rendering uses text chess symbols so white and black pawns render correctly on mobile browsers.

## Database Schema

```sql
users              — id, username, email, password_hash, display_name, avatar, elo_rating, elo_games, elo_wins, elo_losses, elo_draws
user_sessions      — id, user_id, token_hash, expires_at
games              — id, white_player_id, black_player_id, status, fen, result, time_control, increment, created_at, finished_at
moves              — id, game_id, move_number, uci_move, san, played_by, created_at
game_history       — id, user_id, game_id, opponent, opponent_elo, player_color, result, player_elo_before/after, elo_change, performance_elo, move_count, game_duration_s
theory_lessons     — id, title, category, difficulty, description, estimated_minutes, key_concepts, content (full JSON)
theory_progress    — id, user_id, lesson_id, completed, last_position_index, exercise_score, completed_at, updated_at
```

## License

Apache License 2.0. See [LICENSE](LICENSE).
