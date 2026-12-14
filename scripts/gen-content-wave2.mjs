// Wave 2 of the course expansion: five themed lessons built from legal
// move lines and validated endgame positions, plus corrections to three
// existing lessons whose commentary did not match the position.
//
//   node scripts/gen-content-wave2.mjs [--dry-run]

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

function splitMoves(moves) {
  return String(moves).trim().split(/\s+/).filter(Boolean);
}

function fenBefore(moves, ply) {
  const chess = new Chess();
  const sans = splitMoves(moves);
  for (let i = 0; i < ply; i++) {
    try {
      chess.move(sans[i]);
    } catch {
      throw new Error(`Illegal setup move '${sans[i]}' at ply ${i}: ${moves}`);
    }
  }
  return { fen: chess.fen(), expected: sans[ply], turn: chess.turn() };
}

function linePos(spec) {
  const { fen, expected } = fenBefore(spec.line, spec.ply);
  const chess = new Chess(fen);
  const move = spec.expected || expected;
  try {
    chess.move(move);
  } catch {
    throw new Error(`Illegal expected move '${move}' at ply ${spec.ply}: ${spec.line}`);
  }
  return {
    fen,
    commentary: spec.commentary,
    expectedMove: move,
    hints: spec.hints,
    ...(spec.arrows ? { arrows: spec.arrows } : {}),
    ...(spec.highlights ? { highlights: spec.highlights } : {}),
  };
}

function customPos(spec) {
  const chess = new Chess(spec.fen);
  if (spec.expectedMove) {
    try {
      chess.move(spec.expectedMove);
    } catch {
      throw new Error(`Illegal expected move '${spec.expectedMove}' in ${spec.fen}`);
    }
  }
  return {
    fen: spec.fen,
    commentary: spec.commentary,
    ...(spec.expectedMove ? { expectedMove: spec.expectedMove } : {}),
    ...(spec.hints ? { hints: spec.hints } : {}),
    ...(spec.arrows ? { arrows: spec.arrows } : {}),
    ...(spec.highlights ? { highlights: spec.highlights } : {}),
  };
}

function lineExercise(spec) {
  const { fen, expected, turn } = fenBefore(spec.line, spec.ply);
  const chess = new Chess(fen);
  const move = spec.expected || expected;
  chess.move(move);
  return {
    fen,
    title: spec.title,
    description: spec.description,
    targetColor: turn,
    expectedMoves: [move],
    hints: spec.hints,
    maxMoves: 1,
    orientation: turn === 'b' ? 'black' : 'white',
  };
}

function customExercise(spec) {
  return {
    fen: spec.fen,
    title: spec.title,
    description: spec.description,
    targetColor: spec.fen.split(' ')[1] === 'b' ? 'b' : 'w',
    expectedMoves: spec.expectedMoves,
    hints: spec.hints,
    maxMoves: 1,
    orientation: spec.fen.split(' ')[1] === 'b' ? 'black' : 'white',
    ...(spec.highlights ? { highlights: spec.highlights } : {}),
  };
}

const MINORITY = 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 cxd5 exd5 b4 Re8 a4 Nf8 Rc1 a6 b5 axb5 axb5';
const MINORITY_COUNTER = 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 cxd5 exd5 b4 c5 bxc5 Bxc5';
const HANGING = 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 cxd5 exd5 a3 Bxc3 bxc3 c4 Ne5 Bd7';
const IQP = 'd4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6 g3 Nf6 Bg2 Be7 O-O O-O Bg5 Be6 Rc1 Rc8 Ne5 Nxe5 dxe5';

const lessons = [];

lessons.push({
  id: 'minority-attack',
  title: 'The Minority Attack',
  category: 'middlegame',
  difficulty: 'intermediate',
  description: 'The classic plan against the Carlsbad structure: use the queenside pawn minority to create a weakness, open a file, and give the rooks a target.',
  estimatedMinutes: 24,
  keyConcepts: ['Carlsbad structure', 'The b4-b5 lever', 'Minority vs majority', 'Open c-file', 'Black counterplay'],
  sections: [
    {
      title: 'The Carlsbad Structure',
      content: 'The Carlsbad structure arises from the Queen\'s Gambit Exchange. White has pawns on a2, b2, c2 and d4; Black has a7, b7, c7? No — after the exchange Black\'s c-pawn is gone and the d-pawns remain. White\'s b-pawn minority attacks Black\'s b7 pawn and the c6 square.',
      positions: [
        linePos({
          line: MINORITY, ply: 12,
          commentary: 'White exchanges on d5 to fix the structure. Black\'s d5 pawn is now isolated from the queenside majority, and White can begin the minority attack.',
          hints: ['Trade on d5 to fix the pawn structure.', 'The minority attack starts on the queenside.'],
          highlights: [{ square: 'd5', color: 'yellow', label: 'target' }],
        }),
        linePos({
          line: MINORITY, ply: 14,
          commentary: 'The minority attack begins: b4 prepares b5, attacking the b7 pawn and opening the c-file.',
          hints: ['Push the b-pawn.', 'The goal is to open the c-file.'],
          arrows: [{ from: 'b2', to: 'b4', color: 'blue', label: 'minority' }],
          highlights: [{ square: 'c6', color: 'yellow', label: 'weak square' }],
        }),
        linePos({
          line: MINORITY, ply: 16,
          commentary: 'a4 supports the b5 advance and prevents Black from meeting b5 with ...a5. The queenside pawns are ready to roll.',
          hints: ['Support b5 with a4.', 'Do not let Black play ...a5.'],
          arrows: [{ from: 'a2', to: 'a4', color: 'blue' }],
        }),
      ],
    },
    {
      title: 'The b5 Break',
      content: 'b5 is the point of the attack. It challenges Black\'s b7 pawn, opens the c-file, and creates a passed pawn if Black captures. Black must decide whether to capture, block, or counter in the centre.',
      positions: [
        linePos({
          line: MINORITY, ply: 20,
          commentary: 'The break: b5 attacks the b7 pawn and forces Black to make a structural concession.',
          hints: ['Push b5.', 'The b7 pawn is the target.'],
          arrows: [{ from: 'b4', to: 'b5', color: 'green' }],
          highlights: [{ square: 'b7', color: 'red', label: 'target' }],
        }),
        linePos({
          line: MINORITY, ply: 21,
          commentary: 'Black captures on b5. This opens the c-file and gives White a passed a-pawn after the recapture.',
          hints: ['Take on b5.', 'The structure opens in White\'s favour.'],
          arrows: [{ from: 'a6', to: 'b5', color: 'blue' }],
        }),
        linePos({
          line: MINORITY, ply: 22,
          commentary: 'White recaptures with the a-pawn. The c-file is open, the a-pawn is passed, and Black\'s b7 pawn remains a long-term target.',
          hints: ['Recapture toward the centre.', 'The a-pawn becomes passed.'],
          arrows: [{ from: 'a4', to: 'b5', color: 'green' }],
          highlights: [{ square: 'c6', color: 'yellow', label: 'file' }],
        }),
      ],
    },
    {
      title: 'Black\'s Counterplay',
      content: 'Black should not wait passively. The standard antidote is a central strike with ...c5, meeting bxc5 with ...Bxc5, or a timely ...a5. Active counterplay can punish a slow minority attack.',
      positions: [
        linePos({
          line: MINORITY_COUNTER, ply: 15,
          commentary: 'Black strikes in the centre with ...c5 before White completes the queenside plan. The point is to open lines for the bishops and rooks.',
          hints: ['Counter in the centre.', 'Challenge d4 with ...c5.'],
          arrows: [{ from: 'c7', to: 'c5', color: 'red', label: 'counterplay' }],
        }),
        linePos({
          line: MINORITY_COUNTER, ply: 16,
          commentary: 'White captures on c5. The b-file opened, but Black now has a clear route for the bishop.',
          hints: ['Capture on c5.', 'The c-file becomes the battleground.'],
          arrows: [{ from: 'b4', to: 'c5', color: 'green' }],
        }),
        linePos({
          line: MINORITY_COUNTER, ply: 17,
          commentary: 'Black recaptures with the bishop and activates it on the long diagonal. The counterplay has arrived before White\'s attack.',
          hints: ['Recapture with the bishop.', 'The bishop takes the long diagonal.'],
          arrows: [{ from: 'e7', to: 'c5', color: 'blue' }],
        }),
      ],
    },
  ],
  exercises: [
    lineExercise({
      line: MINORITY, ply: 14,
      title: 'Start the Minority Attack',
      description: 'White to play. Begin the queenside plan that creates a target on b7.',
      hints: ['Push the b-pawn.', 'Prepare b5.'],
    }),
    lineExercise({
      line: MINORITY, ply: 20,
      title: 'Find the Break',
      description: 'White to play. Open the position with the thematic pawn break.',
      hints: ['The break is b5.', 'Attack the b7 pawn.'],
    }),
    lineExercise({
      line: MINORITY_COUNTER, ply: 15,
      title: 'Black\'s Antidote',
      description: 'Black to play. Do not wait for White\'s attack; strike in the centre.',
      hints: ['Challenge d4.', 'Play ...c5.'],
    }),
  ],
});

lessons.push({
  id: 'hanging-pawns',
  title: 'Hanging Pawns',
  category: 'middlegame',
  difficulty: 'advanced',
  description: 'A hanging pawn pair on c5 and d5 is both a strength and a target. Learn when to keep it, when to advance, and how to attack it with pieces.',
  estimatedMinutes: 22,
  keyConcepts: ['Hanging pawn centre', 'Blockade', 'The ...c4 advance', 'Piece pressure', 'Trading the blockaders'],
  sections: [
    {
      title: 'The Hanging Pawn Centre',
      content: 'Hanging pawns are a pair on adjacent files with no pawns beside them. They control space and open lines for the pieces, but if they are held back they become targets on the half-open files.',
      positions: [
        linePos({
          line: HANGING, ply: 9,
          commentary: 'Black plays ...d5, creating the hanging pawn pair. The pawns take space and challenge White\'s d4 pawn.',
          hints: ['Play ...d5.', 'Build the central pair.'],
          arrows: [{ from: 'd7', to: 'd5', color: 'blue' }],
          highlights: [{ square: 'c5', color: 'yellow', label: 'pair' }, { square: 'd5', color: 'yellow' }],
        }),
        linePos({
          line: HANGING, ply: 11,
          commentary: '...c5 completes the pair. The pawns control d4 and b4, but White will try to blockade them and attack the base.',
          hints: ['Play ...c5.', 'The pair is now complete.'],
          arrows: [{ from: 'c7', to: 'c5', color: 'blue' }],
        }),
        linePos({
          line: HANGING, ply: 13,
          commentary: 'Black develops the knight to c6, supporting the pawns and preparing to blockade d4.',
          hints: ['Develop the knight.', 'Support the hanging pawns.'],
          arrows: [{ from: 'b8', to: 'c6', color: 'blue' }],
        }),
      ],
    },
    {
      title: 'Trading the Blockaders',
      content: 'White wants to trade the pieces that defend the pawns. A bishop on b4 can be challenged with a3; if Black trades, White recaptures and the c-pawns become targets.',
      positions: [
        linePos({
          line: HANGING, ply: 20,
          commentary: 'White challenges the bishop with a3. The point is to force a trade that leaves Black\'s hanging pawns without a key defender.',
          hints: ['Challenge the bishop.', 'Play a3.'],
          arrows: [{ from: 'a2', to: 'a3', color: 'blue' }],
        }),
        linePos({
          line: HANGING, ply: 21,
          commentary: 'Black trades on c3. This removes a defender of d4, but the bishop leaves the board.',
          hints: ['Trade the bishop.', 'The knight on c3 is a key blockader.'],
          arrows: [{ from: 'b4', to: 'c3', color: 'red' }],
        }),
        linePos({
          line: HANGING, ply: 20,
          commentary: 'White recaptures with the b-pawn. The c-pawns are doubled, but White has gained the bishop pair and targets on the half-open files.',
          hints: ['Recapture with the b-pawn.', 'Open the b-file.'],
          arrows: [{ from: 'b2', to: 'c3', color: 'green' }],
        }),
      ],
    },
    {
      title: 'The Advance',
      content: 'If the hanging pawns are allowed to advance, they can become a steamroller. The defender must decide whether to blockade or allow the advance and attack the resulting weaknesses.',
      positions: [
        linePos({
          line: HANGING, ply: 21,
          commentary: 'Black advances with ...c4, gaining space and fixing the pawn on c4 as a target if White can surround it.',
          hints: ['Advance the c-pawn.', 'Gain queenside space.'],
          arrows: [{ from: 'c5', to: 'c4', color: 'blue' }],
        }),
        linePos({
          line: HANGING, ply: 20,
          commentary: 'White jumps to e5, attacking the c4 pawn\'s support and creating an outpost in the centre.',
          hints: ['Occupy the central outpost.', 'Play Ne5.'],
          arrows: [{ from: 'f3', to: 'e5', color: 'green' }],
          highlights: [{ square: 'c4', color: 'red', label: 'target' }],
        }),
        linePos({
          line: HANGING, ply: 21,
          commentary: 'Black develops the bishop to d7, connecting the rooks and preparing to challenge the e5 knight.',
          hints: ['Develop the bishop.', 'Prepare ...Nxe5.'],
          arrows: [{ from: 'c8', to: 'd7', color: 'blue' }],
        }),
      ],
    },
  ],
  exercises: [
    lineExercise({
      line: HANGING, ply: 9,
      title: 'Build the Pair',
      description: 'Black to play. Establish the hanging pawn centre.',
      hints: ['The first pawn is d5.', 'Take space in the centre.'],
    }),
    lineExercise({
      line: HANGING, ply: 16,
      title: 'Challenge the Defender',
      description: 'White to play. Force a trade that reduces the defence of the hanging pawns.',
      hints: ['Attack the bishop.', 'Play a3.'],
    }),
    lineExercise({
      line: HANGING, ply: 19,
      title: 'Advance the Pawns',
      description: 'Black to play. Gain space with the hanging pawns before White blockades them.',
      hints: ['Push the c-pawn.', 'The pawn goes to c4.'],
    }),
  ],
});

lessons.push({
  id: 'isolated-queen-pawn',
  title: 'The Isolated Queen\'s Pawn',
  category: 'middlegame',
  difficulty: 'intermediate',
  description: 'An isolated queen\'s pawn is a dynamic asset in the middlegame and a target in the endgame. Learn to use the activity, then time the central break.',
  estimatedMinutes: 24,
  keyConcepts: ['IQP activity', 'Piece play', 'The d4-d5 break', 'Blockade', 'Endgame transition'],
  sections: [
    {
      title: 'The IQP as a Strength',
      content: 'The isolated pawn on d4 gives White open lines and active squares. The pieces get natural posts, and the pawn supports a central break. Use the activity before the endgame arrives.',
      positions: [
        linePos({
          line: IQP, ply: 12,
          commentary: 'White fianchettoes the bishop to g2, aiming at the long diagonal and supporting the central break.',
          hints: ['Develop the bishop.', 'The bishop belongs on g2.'],
          arrows: [{ from: 'f1', to: 'g2', color: 'blue' }],
        }),
        linePos({
          line: IQP, ply: 14,
          commentary: 'White castles, keeping the rook connected and the king safe before the central tension resolves.',
          hints: ['Castle kingside.', 'Keep the pieces coordinated.'],
          arrows: [{ from: 'e1', to: 'g1', color: 'blue' }],
        }),
        linePos({
          line: IQP, ply: 16,
          commentary: 'White develops the bishop to g5, pinning the f6 knight and increasing pressure on d5.',
          hints: ['Develop with tempo.', 'Play Bg5.'],
          arrows: [{ from: 'c1', to: 'g5', color: 'green' }],
          highlights: [{ square: 'd5', color: 'yellow', label: 'target' }],
        }),
      ],
    },
    {
      title: 'Piece Activity',
      content: 'Every piece should find a job. The rook belongs on the c-file, the bishop on the long diagonal, and the knight on e5 or a central outpost. Activity is the compensation for the isolated pawn.',
      positions: [
        linePos({
          line: IQP, ply: 10,
          commentary: 'White supports the centre with g3, preparing the fianchetto and keeping the d4 pawn protected.',
          hints: ['Support the centre.', 'Prepare Bg2 with g3.'],
          arrows: [{ from: 'g2', to: 'g3', color: 'blue' }],
        }),
        linePos({
          line: IQP, ply: 17,
          commentary: 'Black develops the bishop to e6, challenging White\'s grip on d5 and preparing to blockade the pawn.',
          hints: ['Develop the bishop.', 'Challenge the long diagonal.'],
          arrows: [{ from: 'c8', to: 'e6', color: 'red' }],
        }),
        linePos({
          line: IQP, ply: 18,
          commentary: 'White seizes the c-file with Rc1, giving the rook a target and preparing to invade on c7.',
          hints: ['Take the open file.', 'Play Rc1.'],
          arrows: [{ from: 'a1', to: 'c1', color: 'green' }],
          highlights: [{ square: 'c7', color: 'yellow' }],
        }),
      ],
    },
    {
      title: 'The Central Break',
      content: 'The IQP\'s ultimate resource is the central break. When the pieces are ready, the pawn advances or a knight lands on e5 to open lines. The timing decides whether the pawn becomes a strength or a target.',
      positions: [
        linePos({
          line: IQP, ply: 20,
          commentary: 'The knight jumps to e5, the key central outpost. Black must decide whether to trade or allow the knight to dominate.',
          hints: ['Occupy e5.', 'The knight attacks c6 and f7.'],
          arrows: [{ from: 'f3', to: 'e5', color: 'green' }],
          highlights: [{ square: 'e5', color: 'yellow', label: 'outpost' }],
        }),
        linePos({
          line: IQP, ply: 21,
          commentary: 'Black trades on e5, removing the strong knight but opening the d-file and giving White a central pawn mass.',
          hints: ['Trade the knight.', 'The c6 knight captures on e5.'],
          arrows: [{ from: 'c6', to: 'e5', color: 'red' }],
        }),
        linePos({
          line: IQP, ply: 22,
          commentary: 'White recaptures with the d-pawn, opening the d-file and giving the rook a new route to the centre.',
          hints: ['Recapture toward the centre.', 'The d-file opens.'],
          arrows: [{ from: 'd4', to: 'e5', color: 'green' }],
          highlights: [{ square: 'd5', color: 'yellow' }],
        }),
      ],
    },
  ],
  exercises: [
    lineExercise({
      line: IQP, ply: 16,
      title: 'Increase the Pressure',
      description: 'White to play. Develop with tempo and pin the knight in front of the pawn.',
      hints: ['The bishop belongs on g5.', 'Pin the f6 knight.'],
    }),
    lineExercise({
      line: IQP, ply: 18,
      title: 'Seize the File',
      description: 'White to play. Give the rook an open file and a target.',
      hints: ['The rook goes to c1.', 'The c-file is the route.'],
    }),
    lineExercise({
      line: IQP, ply: 20,
      title: 'Occupy the Outpost',
      description: 'White to play. Put the knight on the central outpost before the pawns are traded.',
      hints: ['The knight belongs on e5.', 'It attacks c6 and f7.'],
    }),
  ],
});

lessons.push({
  id: 'defensive-technique',
  title: 'Defensive Technique',
  category: 'middlegame',
  difficulty: 'intermediate',
  description: 'Defence is not passive. Learn to meet threats, counterattack when the position allows it, and simplify into fortresses when material is against you.',
  estimatedMinutes: 20,
  keyConcepts: ['Meeting threats', 'Counterattack', 'Fortress', 'Simplification', 'Active defence'],
  sections: [
    {
      title: 'Meet the Threat',
      content: 'Before choosing a plan, identify the opponent\'s immediate threat. A single defensive move can neutralize an attack and give you time to organize your own play.',
      positions: [
        customPos({
          fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 b - - 0 1',
          expectedMove: 'Kf8',
          commentary: 'White threatens Re8 mate on the back rank. Black steps off the rank with ...Kf8, giving the king a flight square.',
          hints: ['The back rank is the danger.', 'Step off the eighth rank.'],
          arrows: [{ from: 'g8', to: 'f8', color: 'blue' }],
          highlights: [{ square: 'e8', color: 'red', label: 'threat' }],
        }),
        customPos({
          fen: '8/8/8/3k4/3n4/8/4K3/8 w - - 0 1',
          expectedMove: 'Kd2',
          commentary: 'The black knight on d4 forks the king on e2. White steps to d2, a square the knight does not attack.',
          hints: ['The knight attacks e2.', 'Move to a safe square.'],
          arrows: [{ from: 'e2', to: 'd2', color: 'blue' }],
          highlights: [{ square: 'd4', color: 'red', label: 'fork' }],
        }),
      ],
    },
    {
      title: 'Counterattack',
      content: 'The best defence is often a counterattack. If the opponent\'s pieces are committed, a central strike or a developing move with tempo can turn the tables.',
      positions: [
        customPos({
          fen: 'r1bq1rk1/ppp2ppp/2n5/3np3/1b6/2NP1NP1/PPP1PPBP/R1BQ1RK1 w - - 0 1',
          expectedMove: 'e4',
          commentary: 'Instead of retreating, White strikes at the centralized knight with e4, gaining space and opening the centre while Black\'s pieces are misplaced.',
          hints: ['Challenge the knight.', 'Strike with e4.'],
          arrows: [{ from: 'e2', to: 'e4', color: 'green' }],
          highlights: [{ square: 'd5', color: 'red', label: 'knight' }],
        }),
        customPos({
          fen: 'r2qkb1r/ppp2ppp/2n5/3np1B1/2B5/5N2/PPP2PPP/RN1QK2R w KQkq - 0 1',
          expectedMove: 'Nc3',
          commentary: 'White develops with tempo, attacking the d5 knight and completing development. Active defence beats passive retreat.',
          hints: ['Develop the knight.', 'Attack d5.'],
          arrows: [{ from: 'b1', to: 'c3', color: 'green' }],
          highlights: [{ square: 'd5', color: 'red' }],
        }),
      ],
    },
    {
      title: 'Fortress and Simplification',
      content: 'When material is against you, look for a fortress or a favourable simplification. A blocked structure or opposite-colored bishops can make the extra material useless.',
      positions: [
        customPos({
          fen: '8/8/3k4/2p5/2P5/3B4/6b1/4K3 w - - 0 1',
          expectedMove: 'Kf2',
          commentary: 'The blocked c-pawns and opposite-colored bishops make this a fortress. White can shuffle the king; Black cannot break through.',
          hints: ['Do not advance the pawn.', 'The blockade is the drawing resource.'],
          arrows: [{ from: 'e1', to: 'f2', color: 'blue' }],
          highlights: [{ square: 'c5', color: 'yellow', label: 'blocked' }],
        }),
        customPos({
          fen: '4k3/8/8/4P3/4K3/8/r7/4R3 b - - 0 1',
          expectedMove: 'Ra1',
          commentary: 'The Philidor drawing method: Black keeps the rook active and checks from behind once the pawn advances.',
          hints: ['Keep the rook active.', 'Check from behind.'],
          arrows: [{ from: 'a2', to: 'a1', color: 'blue' }],
        }),
      ],
    },
  ],
  exercises: [
    customExercise({
      fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 b - - 0 1',
      title: 'Stop the Back-Rank Mate',
      description: 'Black to play. White threatens Re8 mate. Find the defensive move.',
      expectedMoves: ['Kf8'],
      hints: ['The back rank is the problem.', 'Move the king off the rank.'],
    }),
    customExercise({
      fen: '8/8/8/3k4/3n4/8/4K3/8 w - - 0 1',
      title: 'Escape the Fork',
      description: 'White to play. The knight attacks the king. Step to a safe square.',
      expectedMoves: ['Kd2'],
      hints: ['Do not stay on the knight\'s lines.', 'd2 is safe.'],
    }),
    customExercise({
      fen: '4k3/8/8/4P3/4K3/8/r7/4R3 b - - 0 1',
      title: 'Set Up the Philidor Draw',
      description: 'Black to play. Keep the rook active and prepare checks from behind.',
      expectedMoves: ['Ra1'],
      hints: ['The rook belongs behind the pawn.', 'Play ...Ra1.'],
    }),
  ],
});

lessons.push({
  id: 'same-colored-bishops',
  title: 'Same-Colored Bishops',
  category: 'endings',
  difficulty: 'intermediate',
  description: 'Same-colored bishops do not automatically draw. Learn how the active bishop, the good bishop, and king penetration decide these endings.',
  estimatedMinutes: 18,
  keyConcepts: ['Active bishop', 'Good vs bad bishop', 'King penetration', 'Second weakness', 'Blocked pawns'],
  sections: [
    {
      title: 'The Active Bishop',
      content: 'With bishops on the same color, the side whose bishop has more squares is effectively a piece up. Activity matters more than material when the pawns are fixed.',
      positions: [
        customPos({
          fen: '8/8/3k4/2p5/2P5/3B4/6b1/4K3 w - - 0 1',
          expectedMove: 'Kf2',
          commentary: 'Both bishops are on light squares. White\'s bishop is active and the pawns are blocked; the king can improve without loosening the blockade.',
          hints: ['Improve the king.', 'Do not push the pawn.'],
          arrows: [{ from: 'e1', to: 'f2', color: 'blue' }],
          highlights: [{ square: 'c5', color: 'yellow', label: 'blocked' }],
        }),
        customPos({
          fen: '8/8/3k4/2p5/2P5/3B4/5b2/4K3 w - - 0 1',
          expectedMove: 'Kf1',
          commentary: 'The black bishop checks on f2. White steps aside; the fortress is still intact because the pawns cannot be attacked by the bishop.',
          hints: ['Step off the check.', 'The blockade holds.'],
          arrows: [{ from: 'e1', to: 'f1', color: 'blue' }],
        }),
      ],
    },
    {
      title: 'Good Bishop vs Bad Bishop',
      content: 'A bishop is bad when its own pawns block its diagonals. In same-colored bishop endings, the side with the bad bishop is effectively playing a piece down.',
      positions: [
        customPos({
          fen: '2b5/8/3kp3/2pp4/2P5/3B4/8/4K3 w - - 0 1',
          expectedMove: 'Kf2',
          commentary: 'Black\'s bishop on c8 is entombed behind the e6 and d5 pawns. White\'s bishop on d3 is free, and the king can head for the queenside.',
          hints: ['The black bishop is passive.', 'Improve the king.'],
          arrows: [{ from: 'e1', to: 'f2', color: 'blue' }],
          highlights: [{ square: 'c8', color: 'red', label: 'bad bishop' }],
        }),
        customPos({
          fen: '2b5/8/3kp3/2pp4/2P5/3B4/5K2/8 w - - 0 1',
          expectedMove: 'Ke2',
          commentary: 'White centralizes the king while Black has no useful bishop move. The passive bishop is a permanent liability.',
          hints: ['Bring the king closer.', 'Black has only waiting moves.'],
          arrows: [{ from: 'f2', to: 'e2', color: 'blue' }],
        }),
      ],
    },
    {
      title: 'Creating a Second Weakness',
      content: 'When one weakness is not enough, the stronger side creates a second one on the other wing. The defender\'s bishop cannot cover both, and the king eventually breaks through.',
      positions: [
        customPos({
          fen: '2b5/8/3kp3/2pp4/2P5/3B4/8/3K4 w - - 0 1',
          expectedMove: 'Kc2',
          commentary: 'The white king heads for the queenside to attack the c5/d5 chain from a different angle. Black\'s bishop cannot defend both wings.',
          hints: ['Send the king to the queenside.', 'Create a second weakness.'],
          arrows: [{ from: 'd1', to: 'c2', color: 'blue' }],
          highlights: [{ square: 'c5', color: 'red', label: 'target' }],
        }),
        customPos({
          fen: '2b5/8/3kp3/2pp4/2P5/3B4/6K1/8 w - - 0 1',
          expectedMove: 'Kf2',
          commentary: 'A waiting move keeps the position stable while Black runs out of ideas. The bishop must stay on the long diagonal, so the king is free to maneuver.',
          hints: ['Wait and improve.', 'The king can shuttle.'],
          arrows: [{ from: 'g2', to: 'f2', color: 'blue' }],
        }),
      ],
    },
  ],
  exercises: [
    customExercise({
      fen: '8/8/3k4/2p5/2P5/3B4/6b1/4K3 w - - 0 1',
      title: 'Keep the Blockade',
      description: 'White to play. The position is a draw; improve the king without breaking the blockade.',
      expectedMoves: ['Kf2'],
      hints: ['Do not push the pawn.', 'The king can improve.'],
    }),
    customExercise({
      fen: '2b5/8/3kp3/2pp4/2P5/3B4/5K2/8 w - - 0 1',
      title: 'Centralize the King',
      description: 'White to play. Black\'s bishop is passive; bring the king to a better square.',
      expectedMoves: ['Ke2'],
      hints: ['The king belongs in the centre.', 'Play Ke2.'],
    }),
    customExercise({
      fen: '2b5/8/3kp3/2pp4/2P5/3B4/8/3K4 w - - 0 1',
      title: 'Create the Second Weakness',
      description: 'White to play. Send the king toward the queenside pawn chain.',
      expectedMoves: ['Kc2'],
      hints: ['The c5 pawn is the target.', 'The king goes to c2.'],
    }),
  ],
});

// ---------- corrections to existing lessons ----------
const patches = {
  'common-mistakes': (lesson) => {
    const p = lesson.sections[0].positions[0];
    p.fen = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    p.expectedMove = 'Nxd4';
    p.commentary = 'Nxe5? is the Blackburne Shilling trap: ...Qg5 wins the knight. Trade on d4 instead, remove the attacker, and keep the position sound.';
    p.hints = ['Do not grab e5.', 'The knight on d4 is attacking f3; trade it.'];
    p.arrows = [{ from: 'f3', to: 'd4', color: 'green' }];
    p.highlights = [{ square: 'g5', color: 'red', label: 'trap' }];
    lesson.exercises = lesson.exercises || [];
    lesson.exercises.push({
      fen: 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      title: 'Avoid the Shilling Trap',
      description: 'White to play. Nxe5? loses to ...Qg5. Find the safe move.',
      targetColor: 'w',
      expectedMoves: ['Nxd4'],
      hints: ['The black knight is attacking f3.', 'Trade on d4.'],
      maxMoves: 1,
    });
  },
  'art-of-exchanges': (lesson) => {
    lesson.sections[0].positions[0].commentary = 'Challenge the pin with h3. If Black trades on f3, recapture with the queen and keep the kingside coordinated; the point is to remove the pin without weakening the king.';
    lesson.sections[0].positions[0].hints = ['Attack the pinned bishop.', 'h3 asks the bishop a question.'];
  },
  'bishop-pair': (lesson) => {
    const p = lesson.sections[0].positions[0];
    p.fen = 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7';
    p.expectedMove = 'Be3';
    p.commentary = 'Both sides have the bishop pair. White develops the c1 bishop to e3, keeping the pair coordinated and controlling d4.';
    p.hints = ['Develop the dark-squared bishop.', 'The bishop belongs on e3.'];
    p.arrows = [{ from: 'c1', to: 'e3', color: 'blue' }];
  },
  'knight-vs-bishop': (lesson) => {
    const p = lesson.sections[0].positions[0];
    p.fen = '2b2k2/1p3pp1/p1p1p3/2PpP3/1P1P1P2/4N3/6PP/5K2 w - - 0 1';
    p.expectedMove = 'Nc2';
    p.commentary = 'The black bishop on c8 is entombed behind its own c6, d5, and e6 pawns. The knight is the better minor piece because it can reach the central squares.';
    p.hints = ['The bishop has no open diagonals.', 'The knight can reroute through c2.'];
    p.arrows = [{ from: 'e3', to: 'c2', color: 'blue' }];
    p.highlights = [{ square: 'c8', color: 'red', label: 'bad bishop' }];
  },
};

// ---------- validate and write ----------
let failures = 0;
for (const lesson of lessons) {
  const errors = checkLesson(lesson);
  if (errors.length) {
    failures++;
    console.error(`\n${lesson.id}`);
    for (const e of errors) console.error(`  - ${e}`);
  }
}

for (const [id, patch] of Object.entries(patches)) {
  const file = path.join(FRONTEND_DIR, `${id}.json`);
  if (!fs.existsSync(file)) {
    failures++;
    console.error(`\n${id}: lesson file missing`);
    continue;
  }
  const lesson = JSON.parse(fs.readFileSync(file, 'utf8'));
  patch(lesson);
  const errors = checkLesson(lesson);
  if (errors.length) {
    failures++;
    console.error(`\n${id} (patched)`);
    for (const e of errors) console.error(`  - ${e}`);
  } else {
    lessons.push({ ...lesson, __patched: true });
  }
}

if (failures) {
  console.error(`\n${failures} lesson(s) failed validation; nothing written.`);
  process.exit(1);
}

for (const lesson of lessons) {
  const clean = { ...lesson };
  delete clean.__patched;
  const json = JSON.stringify(clean, null, 2) + '\n';
  if (!DRY) {
    fs.writeFileSync(path.join(FRONTEND_DIR, `${clean.id}.json`), json);
    fs.writeFileSync(path.join(BACKEND_DIR, `${clean.id}.json`), json);
  }
}

console.log(`${DRY ? 'Would write' : 'Wrote'} ${lessons.length} lesson(s): ${lessons.map((l) => l.id).join(', ')}`);
