# Chess Backend

Node.js 26 + Express 5 + TypeScript backend for the chess project. Handles authentication, game state, WebSocket connections, theory lessons/progress, and the chess engine.

## Development

```bash
npm run dev      # Start dev server with tsx watch
npm run build    # Compile TypeScript
npm start        # Run compiled server
npm run migrate  # Apply database schema/migrations
```

## Testing

```bash
npm run test:unit          # Run all unit tests
npm run test:integration   # Run integration tests
```

Tests use the Node.js built-in test runner (`node:test`) with `tsx` for TypeScript execution.

### Test Files

Unit tests (`npm test` / `npm run test:unit`):

| File | Coverage | Tests |
|------|----------|-------|
| `tests/auth-middleware.test.ts` | JWT auth middleware and request typing | 11 |
| `tests/elo.test.ts` | ELO rating calculation engine | 36 |
| `tests/engine-castling.test.ts` | Castling legality and FEN output | 4 |
| `tests/health.test.ts` | Health check route response | 5 |
| `tests/king-safety.test.ts` | King-safety rules in generated moves | 3 |
| `tests/lobby.test.ts` | LobbyManager (join/leave/matching/state) | 23 |
| `tests/logic.test.ts` | Board init, checks, attacks, move generation, cloning | 37 |
| `tests/notation.test.ts` | FEN generation and UCI move parsing | 14 |
| `tests/promotion.test.ts` | Pawn promotion and en passant capture | 12 |
| `tests/theory-lessons.test.ts` | Lesson JSON catalog integrity and shape | 9 |
| `tests/validate.test.ts` | Zod validation middleware | 11 |
| **Total** | | **165** |

Integration tests (`npm run test:integration`) are separate and require PostgreSQL/Redis plus a running backend:

| File | Coverage |
|------|----------|
| `tests/api.integration.ts` | REST auth/theory flow against a live server |
| `tests/ws-scaled-lobby.integration.ts` | Two-client lobby/match/move flow through the frontend proxy |

### Coverage

```
 file          | line % | branch % | funcs %
----------------------------------------------------------
  elo.ts      | 100.00 |    97.62 |  100.00
  index.ts    | 100.00 |   100.00 |  100.00
  logic.ts    | 100.00 |    98.84 |   94.44
  notation.ts | 100.00 |   100.00 |  100.00
  types.ts    |  97.37 |    93.75 |   75.00
  auth.ts     |  93.75 |    92.31 |  100.00
  validate.ts | 100.00 |   100.00 |  100.00
  lobby.ts    | 100.00 |   100.00 |  100.00
----------------------------------------------------------
all files     |  99.43 |    98.47 |   95.00
```

Run coverage report with:
```bash
node --experimental-test-coverage --import tsx --test tests/*.test.ts
```

### Test Infrastructure

- **Runner**: Node.js built-in test runner (`node:test`)
- **TypeScript**: `tsx` for direct TS execution
- **Assertions**: `node:assert/strict`
- **No external test framework** - zero additional dependencies

### Adding New Tests

Create a new file in `tests/` with the `.test.ts` suffix:

```typescript
import assert from 'node:assert/strict';
import test from 'node:test';
import { someFunction } from '../src/someModule.js';

test('describes what the test verifies', () => {
  const result = someFunction(input);
  assert.equal(result, expected);
});
```

## Theory Lessons

Lesson content is bundled in the frontend and mirrored here for seeding/API use:

- `lessons/*.json` — 68 lesson JSON files. These must match `chess-app/src/data/theory/lessons/`.
- `src/db/seed-theory.ts` — upserts every file into `theory_lessons` (`ON CONFLICT (id) DO UPDATE`).
- `src/routes/theory.ts` — public lesson summaries/detail and authenticated progress.
- `theory_lessons` — id, title, category, difficulty, description, estimated_minutes, key_concepts, content (full JSON).
- `theory_progress` — user_id, lesson_id, completed, last_position_index, exercise_score, timestamps.

After adding or editing a lesson, copy it to both lesson directories and reseed:

```bash
# Local development
npx tsx src/db/seed-theory.ts

# Running backend container
oc exec -n chess-project deploy/backend -- node dist/db/seed-theory.js
```

`last_position_index` is a sequential index across the whole lesson, not a packed section/position. Progress rows join to `theory_lessons`, so a new lesson will not appear in progress queries until it is seeded.

Schema and authoring rules: `../docs/THEORY-SCHOOL.md`.

## Environment Variables

Copy `.env.example` to `.env` and configure:

- `PORT` - Server port (default: 3000)
- `DATABASE_URL` - PostgreSQL connection string
- `DB_SSL` - Enable SSL for PostgreSQL when required by the host
- `NODE_ENV` - `production` in deployed containers
- `JWT_SECRET` / `JWT_REFRESH_SECRET` - Access/refresh token signing secrets
- `JWT_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` - Token lifetimes
- `CORS_ORIGIN` - Allowed CORS origins (comma-separated)
- `REDIS_URL` - Redis connection string

## Architecture

```
src/
├── server.ts          # Express app entry point
├── engine/            # Chess engine (logic, notation, ELO, types)
├── routes/            # HTTP routes (auth, health, users, theory)
├── middleware/        # Express middleware (auth, validation)
├── services/          # Business logic services
├── ws/                # WebSocket game server (lobby, rooms)
└── db/                # Database connection, migrations, seed-theory
```
