# Theory School — Content and Engineering Guide

The Theory School is the in-app course system. This document is the fast path for adding, repairing, testing, and deploying lessons.

Current catalogue: **68 lessons, 1,320 positions, 101 exercises** across four categories:

| Category | Lessons | Focus |
| --- | ---: | --- |
| Openings | 20 | Main-line theory with 45–60 positions per lesson |
| Middlegame | 21 | Plans, structures, piece play, defence |
| Endings | 19 | Mates, pawn endings, rook endings, fortresses |
| Fundamentals | 8 | Notation, evaluation, calculation, study habits |

## Data Flow

```
JSON lessons (chess-app/src/data/theory/lessons/*.json)
        │
        ├── frontend bundle ──► Learn → LessonsList → TheoryLesson / ExerciseBoard
        │                                      │
        │                                      └── TheoryContext (localStorage + /api/theory/progress)
        │
        └── copied to backend/lessons ──► seed-theory.ts ──► PostgreSQL theory_lessons
                                                              │
                                                              └── /api/theory/lessons (DB summaries)
```

The frontend is offline-first: the full lesson JSON is bundled by Vite. The backend copy exists for the public lesson API and for joining progress rows to lesson metadata. **A lesson change must be written to both directories.**

## File Map

| Path | Responsibility |
| --- | --- |
| `chess-app/src/data/theory/types.ts` | Lesson, position, exercise, progress, arrow, and highlight types |
| `chess-app/src/data/index.ts` | Auto-discovers lesson JSON, sorts by category/difficulty/title, exposes counters |
| `chess-app/src/lib/theoryBoard.ts` | FEN parsing, SAN/UCI resolution, move application, progress math, arrow helpers |
| `chess-app/src/components/Learn.tsx` | Category dashboard, continue card, overall progress |
| `chess-app/src/components/LessonsList.tsx` | Search, difficulty filters, lesson cards, progress bars |
| `chess-app/src/components/TheoryLesson.tsx` | Board, aids, hints, solution, position navigation, resume |
| `chess-app/src/components/ExerciseBoard.tsx` | Scored practice, replies, alternatives, solution playback |
| `chess-app/src/components/BoardAnnotations.tsx` | SVG arrows and highlighted squares |
| `chess-app/src/context/TheoryContext.tsx` | Loads local + API progress; saves progress |
| `backend/lessons/*.json` | Mirror of the bundled lessons for seeding/API |
| `backend/src/db/seed-theory.ts` | Upserts every lesson into `theory_lessons` |
| `backend/src/routes/theory.ts` | Lesson summaries, lesson detail, progress upsert/read |

## Lesson Schema

A lesson is one JSON object. Required fields:

```json
{
  "id": "minority-attack",
  "title": "The Minority Attack",
  "category": "middlegame",
  "difficulty": "intermediate",
  "description": "One or two sentences shown on the card and lesson header.",
  "estimatedMinutes": 24,
  "keyConcepts": ["Carlsbad structure", "b4-b5 lever", "Open c-file"],
  "sections": [
    {
      "title": "The Carlsbad Structure",
      "content": "2–4 sentences of instruction for this section.",
      "positions": [
        {
          "fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
          "commentary": "1–2 sentences about this exact position.",
          "expectedMove": "e4",
          "hints": ["Move the king's pawn two squares."],
          "arrows": [{ "from": "e2", "to": "e4", "color": "green", "label": "plan" }],
          "highlights": [{ "square": "e4", "color": "yellow", "label": "target" }],
          "orientation": "white"
        }
      ]
    }
  ],
  "exercises": [
    {
      "fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
      "title": "Find e4",
      "description": "White to play.",
      "targetColor": "w",
      "expectedMoves": ["e4"],
      "replyMoves": [],
      "hints": ["King's pawn."],
      "maxMoves": 1
    }
  ]
}
```

### Positions

- `expectedMove` may be **SAN** (`Nf3`, `O-O`, `exd5`, `e8=Q+`) or **UCI** (`g1f3`, `e1g1`, `e7e8q`). Prefer SAN for readability.
- Omit `expectedMove` for pure illustration positions; free moves are then allowed.
- `arrows` and `highlights` are conceptual aids, shown when **Aids** is on. Colors: `blue`, `green`, `red`, `yellow`.
- `orientation` is optional and defaults to White.

### Exercises

- `maxMoves === 1` with multiple `expectedMoves` means **alternatives** — any listed move is accepted.
- `maxMoves > 1` means a **sequence**: `expectedMoves` are the learner's moves and `replyMoves[i]` is the opponent's reply between moves `i` and `i+1`. The reply list must have `expectedMoves.length - 1` entries.
- The exercise FEN must have `targetColor` to move.
- The board auto-plays `replyMoves`; no manual opponent moves are needed.

### Legal-position rules

Every FEN must have exactly one white king and one black king, kings must not be adjacent, and the side that just moved must not have left its own king in check. Every `expectedMove` must be legal in its FEN.

## Progress

`TheoryProgress.lastPositionIndex` is a **sequential 0-based position index across the whole lesson**, not a section/position pair. `resumePosition()` clamps stale indexes after content edits. Older builds used a packed `section*10+position` value; it is interpreted as sequential during migration and may land near, not exactly at, the old position.

The UI saves progress whenever the learner changes position and stores completion/score separately. `TheoryContext` merges API and localStorage progress, keeping local-only fields such as `lastViewedAt` for the Continue card.

## Adding or Editing a Lesson

1. Edit or add `chess-app/src/data/theory/lessons/<id>.json`.
2. Copy the same file to `backend/lessons/<id>.json`.
3. Validate all lessons:

   ```bash
   cd /Users/carlos/chess-project
   node scripts/validate-lessons.mjs chess-app/src/data/theory/lessons
   ```

4. Run the catalogue integrity tests:

   ```bash
   cd chess-app
   PATH=/opt/homebrew/bin:$PATH npx vitest run tests/unit/theoryContent.test.ts
   ```

5. Run the full frontend suite/coverage:

   ```bash
   PATH=/opt/homebrew/bin:$PATH npm run test:unit:coverage
   ```

6. Rebuild and sync native shells if the content changed:

   ```bash
   PATH=/opt/homebrew/bin:$PATH npm run build
   PATH=/opt/homebrew/bin:$PATH npx cap sync ios
   PATH=/opt/homebrew/bin:$PATH npx cap sync android
   ```

7. Deploy the frontend/backend images, then reseed the live database:

   ```bash
   oc exec -n chess-project deploy/backend -- node dist/db/seed-theory.js
   ```

## Helper Scripts

| Script | Purpose |
| --- | --- |
| `scripts/validate-lessons.mjs` | FEN shape, kings, checks, expected moves, exercise sequences, annotation squares |
| `scripts/repair-lessons.mjs` | Targeted repairs for known broken FENs/moves; writes both lesson directories |
| `scripts/gen-extra-lessons.mjs` | Wave-1 openings and themed lessons from legal SAN lines |
| `scripts/gen-content-wave2.mjs` | Wave-2 lessons plus corrections, validated before writing |

Scripts that write lessons write **both** `chess-app/src/data/theory/lessons` and `backend/lessons`. Do not hand-copy one without the other.

## Common Pitfalls

- **Missing king** — validator reports “0 white kings” / “0 black kings”. Add kings in harmless corners and re-check checks.
- **King in check while the wrong side is to move** — the previous move was illegal. Move the checking piece or the king.
- **Multi-move exercise with no replies** — add `replyMoves`, or set `maxMoves: 1` and treat the moves as alternatives.
- **Ambiguous SAN** — `Nd2` when two knights can reach d2 resolves to `null`. Add file/rank disambiguation (`Nbd2`, `N1d2`).
- **Illegal promotion notation** — use `e8=Q` or UCI `e7e8q`.
- **Progress jumps** — `lastPositionIndex` is sequential. Do not reintroduce `section*10+position`.
- **Backend API lacks new lessons** — the seed is manual. Run `seed-theory.js` after deploying the backend.
- **Native app shows old content** — run `npm run build` then `npx cap sync`; native shells embed `dist`.
