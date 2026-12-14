// Targeted repairs for theory lessons that shipped with illegal FENs, moves
// that do not exist in their position, or multi-move exercises with no reply
// moves. Prose is preserved; only the broken chess facts are replaced.
//
//   node scripts/repair-lessons.mjs [--dry-run]

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Chess } from 'chess.js';
import { checkLesson } from './validate-lessons.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT, 'chess-app/src/data/theory/lessons');
const BACKEND_DIR = path.join(ROOT, 'backend/lessons');
const DRY = process.argv.includes('--dry-run');

const position = (fen, expectedMove, commentary, hints) => {
  const out = { fen };
  if (commentary) out.commentary = commentary;
  if (expectedMove) out.expectedMove = expectedMove;
  if (hints) out.hints = hints;
  return out;
};

// id -> section -> position -> patch
const POSITION_PATCHES = {
  'bishop-endings': {
    0: { 0: position('k7/8/8/8/3B4/8/4b3/6K1 w - - 0 1', 'Bc5') },
    1: { 0: position('k7/8/8/8/3B4/8/5N2/6K1 w - - 0 1', 'Bc5') },
    2: { 0: position('k7/8/8/8/3P4/3B4/8/4B1K1 w - - 0 1', 'd5') },
  },
  'blocked-pawns': {
    0: { 0: position('k7/8/4p3/4P3/8/8/8/6K1 w - - 0 1', 'Kf2') },
    1: { 0: position('k7/8/8/4p3/4N3/8/8/6K1 w - - 0 1', 'Kf2') },
  },
  'knight-endings': {
    0: {
      0: position('k7/8/8/4n3/4P3/8/8/6K1 w - - 0 1', 'Kf2'),
      1: position('k7/8/8/3N4/4p3/8/8/6K1 b - - 0 1', 'Kb7'),
    },
    1: { 0: position('k7/8/8/4n3/4K3/8/8/8 w - - 0 1', 'Kd4') },
    2: { 0: position('k7/8/4b3/8/4P3/8/8/6K1 w - - 0 1', 'Kf2') },
  },
  'minor-piece-endings': {
    0: { 0: position('k7/8/3b4/8/3B4/8/8/6K1 w - - 0 1', 'Bc5') },
    1: { 0: position('k7/8/8/3N4/3p4/8/8/6K1 w - - 0 1', 'Kf2') },
    2: { 0: position('7k/8/8/4p3/4B3/8/8/6K1 w - - 0 1', 'Bf5') },
  },
  'queen-endings': {
    0: {
      0: position('7k/8/5K2/8/8/8/8/4Q3 w - - 0 1', 'Qe8+', 'White to move. The black king is on the edge; check from behind with the queen while your king covers the escape squares.'),
      1: position('k7/8/8/8/8/8/5K2/4Q3 w - - 0 1', 'Qe8+', 'The queen checks from behind along the eighth rank, forcing the black king toward the edge.'),
    },
    1: {
      0: position('7k/8/5KQ1/8/8/8/8/8 w - - 0 1', 'Qg7#', 'White to move. Do not stalemate: the king covers g7, so the queen can mate on that square.'),
      1: position('7k/4Q3/5K2/8/8/8/8/8 w - - 0 1', 'Qg7#', 'Correct technique: the king controls g7 while the queen delivers mate on the same square.'),
    },
    2: {
      0: position('8/8/8/8/8/5P2/5Q1p/K6k w - - 0 1', 'Qf1+', 'White to move. A black pawn is one step from promotion. Check from the side to stop it without allowing stalemate.'),
    },
  },
  'rook-endings': {
    2: { 0: position('8/4P3/8/8/8/3k4/8/4R1K1 w - - 0 1') },
    3: { 0: position('8/8/4k3/8/4P3/4K3/8/4R3 w - - 0 1', undefined, 'A practical model: the rook supports the passed pawn from behind while the king is active.') },
  },
  'attacking-the-king': {
    3: { 1: position('6k1/5ppp/8/8/4B3/8/5PPP/4R1K1 w - - 0 1', 'Bxh7+') },
  },
  'open-files-rooks': {
    0: { 0: position(undefined, 'Rxd8+', 'The d-file is open. White should trade on d8 to remove the only defender of the file and expose the black king.') },
  },
  'pawn-breaks': {
    0: { 0: position(undefined, 'dxc4', 'Black can challenge White\'s center immediately with ...dxc4, opening the c-file and creating a target on c4.') },
  },
  'pawn-races': {
    0: { 0: position('k7/6p1/8/8/8/1p6/P5K1/8 w - - 0 1', 'a4') },
  },
  'weak-pawns': {
    0: { 0: position('3rr1k1/pp3ppp/2n2n2/3p4/4P3/2N2N2/PP3PPP/3RR1K1 w - - 0 1', 'Nd4') },
  },
  'zugzwang': {
    0: { 0: position('8/4k3/8/4K3/8/8/8/8 w - - 0 1', 'Kd5', 'White is in zugzwang: any king move yields the opposition, and the compulsion to move is fatal.') },
    1: { 0: position('8/p7/P7/8/8/8/2k5/K7 w - - 0 1', 'Ka2') },
  },
  'pawn-structures': {
    2: { 2: position('r6k/8/8/8/3P4/8/8/4R1K1 w - - 0 1') },
  },
  'king-and-pawn': {
    1: { 1: position('4k3/8/8/8/4P3/8/4K3/8 w - - 0 1', 'Kf3', 'White\'s king is slightly closer to the key squares. Step toward them while keeping the pawn protected.') },
  },
  'rook-vs-minor': {
    0: { 1: position('k7/8/8/8/8/8/5B2/6RK w - - 0 1', 'Rg2') },
  },
};

// id -> exercise index -> patch
const EXERCISE_PATCHES = {
  'bishop-endings': {
    0: position('k7/8/8/8/3P4/3B4/5b2/7K w - - 0 1', 'd5'),
  },
  'blocked-pawns': {
    1: {
      fen: '8/8/3k4/4p3/4N3/8/6K1/8 b - - 0 1',
      title: 'Attack the Blockader',
      description: 'Black to play. The white knight blockades your e5 pawn. Bring your king closer to challenge it.',
      expectedMoves: ['Ke6'],
      hints: ['The knight on e4 cannot be driven by a pawn.', 'Approach with the king: Ke6 attacks the blockade.'],
      maxMoves: 1,
    },
  },
  'knight-endings': {
    0: position('k7/8/8/3N4/4p3/8/4K3/8 w - - 0 1', 'Kf2'),
    1: {
      fen: 'k7/8/8/4n3/4K3/8/8/8 b - - 0 1',
      title: 'Fork the King',
      description: 'Black to play. Find the knight move that attacks the white king and gains time.',
      expectedMoves: ['Nc4'],
      hints: ['The knight can jump to a square that attacks the king.', 'Nc4 hits the king and the a5-e1 diagonal.'],
      maxMoves: 1,
    },
  },
  'minor-piece-endings': {
    0: {
      fen: 'k7/8/3n4/8/3B4/8/8/6K1 w - - 0 1',
      title: 'Activate the Bishop',
      description: 'White to play. The bishop is more active than the knight. Find a strong central post.',
      expectedMoves: ['Bc5'],
      hints: ['A bishop belongs on a long diagonal.', 'Bc5 eyes the black king and the queenside.'],
      maxMoves: 1,
    },
    1: {
      fen: 'k7/8/8/4p3/4B3/8/8/6K1 b - - 0 1',
      title: 'Keep the Pawn Safe',
      description: 'Black to play. The white bishop cannot attack the e5 pawn. Improve your king while keeping the pawn on its colour.',
      expectedMoves: ['Ka7'],
      hints: ['The bishop is the wrong colour for e5.', 'Step the king off the long diagonal.'],
      maxMoves: 1,
    },
  },
  'queen-endings': {
    0: {
      fen: 'k7/8/8/8/8/8/5K2/4Q3 w - - 0 1',
      title: 'Check From Behind',
      description: 'White to play and win. Use the checking-from-behind technique to force the black king back while your king advances.',
      expectedMoves: ['Qe8+'],
      hints: ['Put the queen behind the king on the eighth rank.', 'The check comes from a distance.'],
      maxMoves: 1,
    },
    1: {
      fen: '7k/4Q3/5K2/8/8/8/8/8 w - - 0 1',
      title: 'Mate Without Stalemate',
      description: 'White to play toward checkmate. Use the king to cover g7, then deliver mate with the queen.',
      expectedMoves: ['Qg7#'],
      hints: ['The king already controls g7.', 'Put the queen on g7 — protected by the king.'],
      maxMoves: 1,
    },
  },
  'attacking-the-king': {
    1: position('6k1/5ppp/8/8/4B3/8/5PPP/4R1K1 w - - 0 1', 'Bxh7+'),
  },
  'common-mistakes': {
    0: {
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2',
      title: 'Punish the Weakened Kingside',
      description: 'White has played f3 and g4, badly weakening the king. Black to move: deliver the punishment.',
      targetColor: 'b',
      expectedMoves: ['Qh4#'],
      hints: ['The queen has a long diagonal to h4.', 'Do not defend — attack the exposed king.'],
      maxMoves: 1,
    },
  },
  'open-files-rooks': {
    0: { ...position(undefined, 'Rxd8+'), description: 'White to play. Contest the open d-file by trading the rook on d8.' },
  },
  'pawn-breaks': {
    0: { ...position(undefined, 'dxc4'), description: 'Black to play. Challenge White\'s center with the thematic ...dxc4 lever.' },
  },
  'pawn-races': {
    0: position('k7/6p1/8/8/8/1p6/P5K1/8 w - - 0 1', 'a4'),
  },
  'piece-activity': {
    0: {
      fen: 'r1bq1rk1/ppp2ppp/2np1n2/8/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 7',
      expectedMoves: ['Be3', 'Qd2', 'Rfe1'],
      maxMoves: 1,
      description: 'White to play. Improve one piece without creating a weakness. Any of the three quiet improving moves is correct.',
    },
  },
  'weak-pawns': {
    0: position('3rr1k1/pp3ppp/2n2n2/3p4/4P3/2N2N2/PP3PPP/3RR1K1 w - - 0 1', 'Nd4'),
  },
  'zugzwang': {
    0: {
      fen: '8/8/8/3k4/3p4/3K4/8/8 w - - 0 1',
      expectedMoves: ['Kd2', 'Ke2', 'Kc2'],
      maxMoves: 1,
    },
  },
  'pawn-structures': {
    0: {
      fen: '8/8/8/8/3P4/8/8/4K1k1 w - - 0 1',
      expectedMoves: ['d5', 'd6', 'd7', 'd8=Q'],
      replyMoves: ['Kh2', 'Kg3', 'Kf4'],
      maxMoves: 4,
      description: 'White to play. Advance the passed d-pawn with king support. Black\'s king is too far to stop it.',
    },
    1: {
      fen: '8/5pk1/5p2/8/8/5P2/5PP1/7K w - - 0 1',
      expectedMoves: ['f4', 'g4', 'f5'],
      replyMoves: ['Kf8', 'Ke7'],
      maxMoves: 3,
      description: 'White to play. Use the pawn majority: advance f4 and g4 to create a passed pawn, then push f5.',
    },
  },
  'opposition-triangulation': {
    0: {
      fen: '8/8/4k3/8/4K3/8/4P3/8 w - - 0 1',
      expectedMoves: ['Kd4', 'Kf4', 'Ke3'],
      maxMoves: 1,
    },
  },
  'passed-pawns': {
    0: {
      fen: '6k1/5ppp/8/1p6/P7/8/5PPP/6K1 w - - 0 1',
      expectedMoves: ['a5', 'axb5'],
      maxMoves: 1,
      description: 'White to play. The a-pawn is an outside passer. Push it or capture on b5 to create a distant passed pawn.',
    },
  },
  'rook-vs-minor': {
    0: {
      expectedMoves: ['Rg3', 'Rg5+'],
      maxMoves: 1,
    },
  },
  'openings-principles': {
    0: {
      expectedMoves: ['Nf3', 'Bc4', 'O-O'],
      replyMoves: ['e5', 'Nc6'],
      maxMoves: 3,
    },
  },
  'king-and-pawn': {
    1: {
      expectedMoves: ['Kd5', 'Kd6', 'Ke6'],
      maxMoves: 1,
      description: 'White to play. The key squares for the e4 pawn are c6, d6, and e6. Step the king toward one of them.',
      hints: ['The key squares for a pawn on e4 are c6, d6, and e6.', 'Any king move toward those squares is correct.'],
    },
  },
};

function applyPatches(lesson) {
  const positionPatches = POSITION_PATCHES[lesson.id] || {};
  for (const [sectionIndex, patches] of Object.entries(positionPatches)) {
    const section = lesson.sections[Number(sectionIndex)];
    for (const [positionIndex, patch] of Object.entries(patches)) {
      const index = Number(positionIndex);
      if (!section.positions[index]) {
        section.positions[index] = { ...patch };
        continue;
      }
      const target = section.positions[index];
      for (const [key, value] of Object.entries(patch)) {
        if (value !== undefined) target[key] = value;
      }
    }
  }

  const exercisePatches = EXERCISE_PATCHES[lesson.id] || {};
  for (const [exerciseIndex, patch] of Object.entries(exercisePatches)) {
    const target = lesson.exercises[Number(exerciseIndex)];
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      if (key === 'expectedMove') target.expectedMoves = [value];
      else target[key] = value;
    }
  }
}

function validateExerciseSequences(lesson) {
  const errors = [];
  for (const [index, exercise] of (lesson.exercises || []).entries()) {
    const max = exercise.maxMoves || exercise.expectedMoves.length;
    if (max <= 1) continue;
    const chess = new Chess(exercise.fen);
    for (let i = 0; i < exercise.expectedMoves.length; i++) {
      try {
        chess.move(exercise.expectedMoves[i]);
      } catch {
        errors.push(`${lesson.id} ex${index}: move ${i} '${exercise.expectedMoves[i]}' is illegal`);
        break;
      }
      if (i < exercise.expectedMoves.length - 1) {
        const reply = (exercise.replyMoves || [])[i];
        if (!reply) {
          errors.push(`${lesson.id} ex${index}: missing reply ${i}`);
          break;
        }
        try {
          chess.move(reply);
        } catch {
          errors.push(`${lesson.id} ex${index}: reply ${i} '${reply}' is illegal`);
          break;
        }
      }
    }
  }
  return errors;
}

const files = fs.readdirSync(FRONTEND_DIR).filter((f) => f.endsWith('.json')).sort();
let changed = 0;
let failures = 0;

for (const file of files) {
  const frontendPath = path.join(FRONTEND_DIR, file);
  const lesson = JSON.parse(fs.readFileSync(frontendPath, 'utf8'));
  const before = JSON.stringify(lesson);
  applyPatches(lesson);
  const after = JSON.stringify(lesson);

  const errors = [...checkLesson(lesson), ...validateExerciseSequences(lesson)];
  if (errors.length) {
    failures++;
    console.error(`\n${file}`);
    for (const error of errors) console.error(`  - ${error}`);
    continue;
  }

  if (before !== after) {
    changed++;
    const json = JSON.stringify(lesson, null, 2) + '\n';
    if (!DRY) {
      fs.writeFileSync(frontendPath, json);
      fs.writeFileSync(path.join(BACKEND_DIR, file), json);
    }
    console.log(`patched ${file}`);
  }
}

console.log(`\n${changed} lesson(s) ${DRY ? 'would change' : 'changed'}, ${failures} with errors`);
if (failures) process.exit(1);
