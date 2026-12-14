// Generate the expanded course catalogue. Opening lessons are built from
// legal SAN lines; middlegame/endgame/fundamental positions are either taken
// from those lines or supplied as validated FENs. Writes the same JSON to the
// frontend bundle and the backend seed directory.
//
//   node scripts/gen-extra-lessons.mjs [--dry-run]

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

function moveLabel(ply, san) {
  const n = Math.floor(ply / 2) + 1;
  return ply % 2 === 0 ? `${n}.${san}` : `${n}...${san}`;
}

function fenBefore(moves, ply) {
  const chess = new Chess();
  const sans = splitMoves(moves);
  for (let i = 0; i < ply; i++) {
    try {
      chess.move(sans[i]);
    } catch {
      throw new Error(`Illegal setup move '${sans[i]}' at ply ${i} in: ${moves}`);
    }
  }
  return { fen: chess.fen(), expected: sans[ply], turn: chess.turn() };
}

function buildOpeningSection(line) {
  const chess = new Chess();
  const sans = splitMoves(line.moves);
  const notes = line.notes || {};
  const positions = [];
  sans.forEach((san, ply) => {
    const fen = chess.fen();
    let result;
    try {
      result = chess.move(san);
    } catch {
      throw new Error(`Illegal move '${san}' at ply ${ply} in line '${line.name}'`);
    }
    const base = notes[ply] ? `${moveLabel(ply, result.san)} — ${notes[ply]}` : `${moveLabel(ply, result.san)}. ${line.fill || 'A main-line move; follow the theory and find it on the board.'}`;
    const position = {
      fen,
      commentary: base,
      expectedMove: result.san,
      hints: [`Play ${result.san}`],
    };
    if (line.highlights?.[ply]) position.highlights = line.highlights[ply];
    if (line.arrows?.[ply]) position.arrows = line.arrows[ply];
    positions.push(position);
  });
  positions.push({
    fen: chess.fen(),
    commentary: line.summary || `End of the ${line.name}. This is the tabiya both sides aim for.`,
  });
  return { title: line.name, content: line.intro, positions };
}

function buildOpening(o) {
  const chess = new Chess();
  const solutions = [];
  if (o.exercise) {
    for (const san of splitMoves(o.exercise.setup)) chess.move(san);
    const fen = chess.fen();
    const targetColor = chess.turn();
    const solution = chess.move(o.exercise.solution);
    solutions.push({
      fen,
      title: o.exercise.title,
      description: o.exercise.description,
      targetColor,
      expectedMoves: [o.exercise.solution],
      hints: o.exercise.hints || [`Play ${solution.san}`],
      maxMoves: 1,
      orientation: targetColor === 'b' ? 'black' : 'white',
    });
  }
  return {
    id: o.id,
    title: o.title,
    category: 'openings',
    difficulty: o.difficulty,
    description: o.description,
    estimatedMinutes: o.estimatedMinutes || 25,
    keyConcepts: o.keyConcepts,
    sections: o.lines.map(buildOpeningSection),
    exercises: solutions,
  };
}

// ---------- non-opening helpers ----------
function linePosition(spec) {
  const { fen, expected } = fenBefore(spec.line, spec.ply);
  const chess = new Chess(fen);
  const move = spec.expected || expected;
  try {
    chess.move(move);
  } catch {
    throw new Error(`Illegal expected move '${move}' at ply ${spec.ply} in: ${spec.line}`);
  }
  const position = { fen, commentary: spec.commentary };
  if (move) position.expectedMove = move;
  if (spec.hints) position.hints = spec.hints;
  if (spec.arrows) position.arrows = spec.arrows;
  if (spec.highlights) position.highlights = spec.highlights;
  if (spec.orientation) position.orientation = spec.orientation;
  return position;
}

function customPosition(spec) {
  const chess = new Chess(spec.fen);
  if (spec.expectedMove) {
    try {
      chess.move(spec.expectedMove);
    } catch {
      throw new Error(`Illegal expected move '${spec.expectedMove}' in ${spec.fen}`);
    }
  }
  const position = { fen: spec.fen, commentary: spec.commentary };
  if (spec.expectedMove) position.expectedMove = spec.expectedMove;
  if (spec.hints) position.hints = spec.hints;
  if (spec.arrows) position.arrows = spec.arrows;
  if (spec.highlights) position.highlights = spec.highlights;
  if (spec.orientation) position.orientation = spec.orientation;
  return position;
}

function lineExercise(spec) {
  const { fen, expected, turn } = fenBefore(spec.line, spec.ply);
  const chess = new Chess(fen);
  try {
    chess.move(spec.expected || expected);
  } catch {
    throw new Error(`Illegal exercise move '${spec.expected || expected}' at ply ${spec.ply}`);
  }
  return {
    fen,
    title: spec.title,
    description: spec.description,
    targetColor: turn,
    expectedMoves: [spec.expected || expected],
    hints: spec.hints,
    maxMoves: 1,
    orientation: turn === 'b' ? 'black' : 'white',
  };
}

function customExercise(spec) {
  const chess = new Chess(spec.fen);
  for (const move of spec.expectedMoves) {
    try {
      chess.move(move);
    } catch {
      throw new Error(`Illegal exercise move '${move}' in ${spec.fen}`);
    }
    if (spec.replyMoves) {
      const reply = spec.replyMoves.shift();
      if (reply) chess.move(reply);
    }
  }
  return {
    fen: spec.fen,
    title: spec.title,
    description: spec.description,
    targetColor: spec.targetColor || (spec.fen.split(' ')[1] === 'b' ? 'b' : 'w'),
    expectedMoves: spec.expectedMoves,
    ...(spec.replyMoves ? { replyMoves: spec.replyMoves } : {}),
    hints: spec.hints,
    maxMoves: spec.maxMoves || spec.expectedMoves.length,
    ...(spec.orientation ? { orientation: spec.orientation } : {}),
    ...(spec.arrows ? { arrows: spec.arrows } : {}),
    ...(spec.highlights ? { highlights: spec.highlights } : {}),
  };
}

const ITALIAN = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6';
const ITALIAN_ND2 = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 Nbd2 O-O';
const QGD = 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Bd3';
const KID = 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O';
const SICILIAN = 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6';
const FRENCH = 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Be2';
const CARO = 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6';
const TWO_KNIGHTS = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5 c6 dxc6 bxc6 Be2 h6';

const lessons = [];

// =====================================================================
// OPENINGS (5)
// =====================================================================
lessons.push(buildOpening({
  id: 'queens-indian',
  title: 'The Queen\'s Indian Defense',
  difficulty: 'intermediate',
  description: 'A flexible, hypermodern answer to 1.d4. Black fianchettoes the queen\'s bishop, controls the centre from a distance, and contests White\'s space with ...c5 and ...d5.',
  estimatedMinutes: 28,
  keyConcepts: ['Queen\'s bishop fianchetto', 'Control of e4', 'The ...c5 lever', 'Petrosian setup', 'Central restraint'],
  lines: [
    {
      name: 'Classical Variation',
      intro: 'White fianchettoes and castles; Black develops the bishop to b7 and challenges the long diagonal with ...Ne4 and ...c5.',
      moves: 'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7 O-O O-O Nc3 Ne4 Qc2 Nxc3 Qxc3 c5',
      notes: {
        3: 'The Queen\'s Indian move: b6 prepares the fianchetto and contests e4.',
        4: 'White fianchettoes to fight for the long diagonal.',
        7: 'Black\'s bishop takes the long diagonal.',
        12: 'The knight heads to e4, the key outpost in this structure.',
        14: 'White challenges the strong knight immediately.',
        17: 'Black strikes at the centre with the thematic ...c5 lever.',
      },
      highlights: {
        7: [{ square: 'b7', color: 'yellow', label: 'bishop' }],
        12: [{ square: 'e4', color: 'red', label: 'outpost' }],
        17: [{ square: 'c5', color: 'green', label: 'lever' }],
      },
      summary: 'A typical Queen\'s Indian tabiya: Black has traded the e4 knight and now pressures d4 with ...c5 and the b7 bishop.',
    },
    {
      name: 'Petrosian Variation',
      intro: 'White plays a3 to stop ...Bb4 and keeps the bishop flexible. Black builds a solid d5/e6 centre and develops naturally.',
      moves: 'd4 Nf6 c4 e6 Nf3 b6 a3 Bb7 Nc3 d5 cxd5 exd5 Bg5 Be7 Bxf6 Bxf6 e3 O-O',
      notes: {
        4: 'a3 is the Petrosian move, preventing ...Bb4 and preparing a future b4.',
        7: 'Black occupies the centre with d5.',
        10: 'White trades on d5 to fix Black\'s pawn structure.',
        12: 'The pin on f6 is a key strategic resource.',
        14: 'Trading on f6 gives Black the bishop pair but weakens the dark squares.',
      },
      summary: 'A sound Petrosian structure: Black has the bishop pair and a solid centre, while White targets the dark squares.',
    },
    {
      name: 'Fianchetto Variation',
      intro: 'Both sides fianchetto. Black uses a check on b4 to develop the bishop and then completes a harmonious setup.',
      moves: 'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Bb4+ Bd2 Be7 Nc3 d5 cxd5 exd5 O-O O-O',
      notes: {
        5: 'The bishop check on b4 disrupts White\'s coordination.',
        6: 'White blocks on d2; the bishop is passive here.',
        8: 'Black re-routes the bishop to e7, keeping the long diagonal open.',
        12: 'Black completes the central challenge with d5.',
        16: 'Both kings are safe; the middlegame revolves around the c- and e-files.',
      },
      summary: 'A balanced fianchetto position. White has more space; Black has a healthy structure and the bishop pair potential.',
    },
  ],
  exercise: {
    setup: 'd4 Nf6 c4 e6 Nf3 b6',
    solution: 'g3',
    title: 'Fianchetto the Bishop',
    description: 'White to play. Develop the king\'s bishop on the long diagonal to fight for e4.',
    hints: ['Prepare the fianchetto with g3.', 'The bishop will go to g2.'],
  },
}));

lessons.push(buildOpening({
  id: 'grunfeld-defense',
  title: 'The Grünfeld Defense',
  difficulty: 'advanced',
  description: 'A sharp, hypermodern defense where Black allows White a big centre and then attacks it with ...d5, piece pressure, and the ...c5 lever.',
  estimatedMinutes: 30,
  keyConcepts: ['Hypermodern centre', 'The ...d5 strike', 'Pawn-majority compensation', 'Exchange Variation', 'Piece pressure on d4'],
  lines: [
    {
      name: 'Exchange Variation',
      intro: 'The most direct test: White builds a broad pawn centre and Black attacks it with pieces and ...c5.',
      moves: 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Bc4 c5 Ne2 Nc6 Be3 O-O',
      notes: {
        3: 'Black allows White the centre and prepares to hit it immediately.',
        5: 'The Grünfeld strike: ...d5 challenges the base of White\'s centre.',
        6: 'White accepts the challenge and gains space.',
        8: 'Black trades the knight to weaken White\'s pawn structure.',
        11: 'The fianchettoed bishop will pressure d4 for the rest of the game.',
        12: 'White\'s bishop takes aim at f7 and supports the centre.',
        14: 'Black strikes with ...c5, the key break against the big centre.',
      },
      highlights: {
        3: [{ square: 'd5', color: 'yellow', label: 'strike' }],
        8: [{ square: 'd4', color: 'red', label: 'target' }],
        14: [{ square: 'c5', color: 'green', label: 'lever' }],
      },
      summary: 'The classic Grünfeld Exchange: White has the centre and the bishop pair; Black has pressure against d4 and a healthy structure.',
    },
    {
      name: 'Russian System',
      intro: 'White develops the queen to b3 to pressure d5 and avoid the main Exchange lines. Black gives up the centre and equalises with ...a6 and ...b5.',
      moves: 'd4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Qb3 dxc4 Qxc4 O-O e4 a6 Be2 b5',
      notes: {
        4: 'Qb3 hits d5 and asks Black a direct question.',
        5: 'Black gives up the centre to gain time and development.',
        7: 'Castling first is safer than grabbing material.',
        9: 'Black expands on the queenside with ...a6 and ...b5.',
        11: 'The queen retreats; Black has equalised comfortably.',
      },
      summary: 'A solid Russian System position: Black has completed development and will pressure the centre with ...c5 and ...b5.',
    },
    {
      name: 'Fianchetto Variation',
      intro: 'White fianchettoes instead of building a broad centre. Black centralises the knight and develops quickly.',
      moves: 'd4 Nf6 c4 g6 Nf3 Bg7 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Nc6 Nc3 O-O',
      notes: {
        4: 'White chooses the quiet fianchetto setup.',
        7: 'Black strikes in the centre with ...d5.',
        9: 'The knight on d5 is active but can be challenged.',
        10: 'The knight retreats to b6, eyeing c4 and a4.',
        13: 'Black develops the last minor piece and prepares ...e5.',
        14: 'Both sides castle; the position is strategically balanced.',
      },
      summary: 'A quiet Grünfeld: Black has easy development and a clear plan of ...e5 or ...c5, while White plays on the queenside.',
    },
  ],
  exercise: {
    setup: 'd4 Nf6 c4 g6 Nc3 d5',
    solution: 'cxd5',
    title: 'Challenge the Centre',
    description: 'White to play. Black just offered the d5 pawn — accept the challenge and build the big centre.',
    hints: ['Take on d5.', 'The pawn on d5 will support e4.'],
  },
}));

lessons.push(buildOpening({
  id: 'pirc-defense',
  title: 'The Pirc Defense',
  difficulty: 'intermediate',
  description: 'A flexible hypermodern defense. Black allows White a broad centre, fianchettoes the king\'s bishop, and strikes back with ...e5 or ...c5.',
  estimatedMinutes: 26,
  keyConcepts: ['Hypermodern setup', 'The ...e5 counterstrike', 'Austrian Attack', 'Fianchettoed bishop', 'Central tension'],
  lines: [
    {
      name: 'Classical System',
      intro: 'White builds a solid centre and develops naturally; Black prepares ...e5 and ...c6 to challenge it.',
      moves: 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O O-O c6 a4 Nbd7 h3 e5',
      notes: {
        1: 'The Pirc move order: Black delays ...e5 and invites White to overextend.',
        3: 'The knight controls e4 and prepares the fianchetto.',
        6: 'The bishop takes the long diagonal.',
        10: 'Black castles before committing in the centre.',
        11: 'c6 supports a future ...b5 and ...e5.',
        15: 'The thematic central strike: Black challenges e4 directly.',
      },
      highlights: {
        7: [{ square: 'g7', color: 'blue', label: 'fianchetto' }],
        11: [{ square: 'c6', color: 'yellow' }],
        15: [{ square: 'e5', color: 'green', label: 'break' }],
      },
      summary: 'A classical Pirc: Black has completed development and equalised with the ...e5 break, leaving a balanced middlegame.',
    },
    {
      name: 'Austrian Attack',
      intro: 'White plays f4 for a kingside pawn storm. Black must react energetically in the centre before White\'s attack arrives.',
      moves: 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O Bd3 Nc6 O-O e5',
      notes: {
        5: 'The Austrian Attack: f4 supports e5 and prepares a kingside storm.',
        7: 'Black develops the bishop and prepares to castle.',
        9: 'Black castles quickly; the king is safe behind the fianchetto.',
        11: 'The knight pressures e5 and d4.',
        13: 'Black strikes in the centre before White can launch the attack.',
      },
      summary: 'A sharp Austrian Attack: White has space on the kingside; Black counters in the centre with ...e5.',
    },
    {
      name: 'Bg5 System',
      intro: 'White develops the bishop to g5 and prepares a queenside attack. Black counters with ...c6 and ...b5.',
      moves: 'e4 d6 d4 Nf6 Nc3 g6 Bg5 Bg7 Qd2 c6 f4 O-O Nf3 b5',
      notes: {
        5: 'The bishop pin on f6 is annoying for Black.',
        7: 'Black completes the fianchetto and prepares to castle.',
        8: 'White connects the queen and bishop, eyeing h6.',
        11: 'Black castles and prepares queenside counterplay.',
        13: 'The queenside expansion begins with ...b5.',
      },
      summary: 'A double-edged Pirc: White attacks on the kingside, Black on the queenside. Both sides must calculate accurately.',
    },
  ],
  exercise: {
    setup: 'e4 d6 d4 Nf6 Nc3 g6',
    solution: 'Nf3',
    title: 'Develop Before Attacking',
    description: 'White to play. Complete development and support the centre before choosing a plan.',
    hints: ['Develop the knight toward the centre.', 'Nf3 supports e5 and prepares castling.'],
  },
}));

lessons.push(buildOpening({
  id: 'alekhine-defense',
  title: 'The Alekhine Defense',
  difficulty: 'intermediate',
  description: 'A provocative defense where Black invites White\'s pawns forward and then attacks the overextended centre. Sharp and theoretically demanding.',
  estimatedMinutes: 28,
  keyConcepts: ['Provocation', 'Overextension', 'The ...dxe5 break', 'Four Pawns Attack', 'Knight rerouting'],
  lines: [
    {
      name: 'Four Pawns Attack',
      intro: 'White grabs maximum space with four pawns. Black must strike at the centre immediately before White consolidates.',
      moves: 'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 f4 dxe5 fxe5 Nc6 Be3 Bf5 Nc3 e6',
      notes: {
        1: 'The Alekhine: the knight invites White\'s pawns forward.',
        2: 'White accepts the challenge and gains space with e5.',
        4: 'The Four Pawns Attack: c4 and f4 build a huge centre.',
        6: 'Black strikes at the base with ...dxe5.',
        8: 'White recaptures and keeps the extra space.',
        10: 'Black develops with tempo, hitting e5.',
        13: 'The bishop develops outside the pawn chain.',
      },
      highlights: {
        2: [{ square: 'e5', color: 'yellow', label: 'space' }],
        5: [{ square: 'd6', color: 'red', label: 'target' }],
        13: [{ square: 'f5', color: 'blue', label: 'bishop' }],
      },
      summary: 'A Four Pawns Attack tabiya: White has space but must defend the centre; Black has active pieces and targets c4 and e5.',
    },
    {
      name: 'Modern Variation',
      intro: 'White develops normally instead of pushing all the pawns. Black fianchettoes and pressures e5.',
      moves: 'e4 Nf6 e5 Nd5 d4 d6 Nf3 g6 Bc4 Nb6 Bb3 Bg7 Ng5 e6 Qf3 Qe7',
      notes: {
        4: 'White develops the knight and supports the centre.',
        5: 'The fianchetto prepares pressure on e5 and d4.',
        6: 'The bishop aims at f7 and supports the centre.',
        8: 'The knight jumps to g5, threatening f7.',
        9: 'Black defends f7 and prepares to challenge the knight.',
        12: 'The queen joins the attack on f7.',
        13: 'Black answers with ...Qe7, defending and preparing ...Nc6.',
      },
      summary: 'A Modern Alekhine: White has attacking chances against f7; Black must finish development and neutralise the pressure.',
    },
    {
      name: 'Exchange Variation',
      intro: 'White trades on d6, fixing Black\'s pawn structure, and develops quickly. Black has a solid but slightly passive game.',
      moves: 'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 exd6 cxd6 Nc3 g6 Be3 Bg7 Rc1 O-O',
      notes: {
        4: 'White builds the centre before deciding how to develop.',
        6: 'The Exchange Variation: White removes the d6 pawn to open lines.',
        7: 'Black recaptures with the c-pawn, keeping the structure flexible.',
        10: 'White develops with a threat against d6.',
        12: 'Black fianchettoes and prepares to castle.',
        14: 'The rook takes the open c-file.',
        15: 'Black castles into safety; the game is roughly balanced.',
      },
      summary: 'An Exchange Alekhine: White has the c-file and more space; Black has a solid structure and good piece play.',
    },
  ],
  exercise: {
    setup: 'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6',
    solution: 'f4',
    title: 'Build the Four Pawns Centre',
    description: 'White to play. Support e5 and create the Four Pawns Attack before Black can undermine the centre.',
    hints: ['The e5 pawn needs support.', 'f4 also prepares a kingside attack.'],
  },
}));

lessons.push(buildOpening({
  id: 'petroff-defense',
  title: 'The Petroff Defense',
  difficulty: 'intermediate',
  description: 'A symmetric, solid defense where Black counters in the centre immediately. Once considered drawish, it is now a sharp fighting weapon.',
  estimatedMinutes: 25,
  keyConcepts: ['Symmetry', 'The e4 outpost', 'Active piece play', 'Central counterattack', 'Modern Attack'],
  lines: [
    {
      name: 'Classical Variation',
      intro: 'The main line: both sides develop naturally and fight for the central files.',
      moves: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7 c4 Nb4',
      notes: {
        3: 'The Petroff: Black counterattacks e4 instead of defending e5.',
        4: 'White takes the pawn, inviting the symmetrical position.',
        6: 'White retreats; the knight on e4 is a strong outpost.',
        8: 'White strikes in the centre with d4.',
        9: 'Black replies with ...d5, freeing the position.',
        12: 'White castles and prepares to pressure e4.',
        14: 'Black\'s knight jumps to b4, hitting d3 and c2.',
      },
      highlights: {
        3: [{ square: 'e4', color: 'yellow', label: 'outpost' }],
        9: [{ square: 'd5', color: 'green', label: 'break' }],
        14: [{ square: 'b4', color: 'red', label: 'knight' }],
      },
      summary: 'A classical Petroff: the position is symmetrical but rich, with both sides fighting for the e- and d-files.',
    },
    {
      name: 'Modern Attack',
      intro: 'White avoids the main lines with Nc3 and a quick Qd2, aiming for active piece play.',
      moves: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 Nc3 Nxc3 dxc3 Be7 Be3 O-O Qd2',
      notes: {
        8: 'The Modern Attack: White develops the knight and prepares a quick queen sortie.',
        9: 'Black trades on c3, damaging White\'s structure.',
        10: 'White recaptures with the c-pawn, opening the d-file.',
        12: 'The bishop develops to e3, eyeing the kingside.',
        14: 'White\'s queen takes a central post, preparing long castling ideas.',
      },
      summary: 'A Modern Attack position: White has the bishop pair and a lead in development; Black must neutralise the pressure on e4.',
    },
    {
      name: 'Steinitz Variation',
      intro: 'White plays d4 immediately, offering a pawn and opening the position. Black accepts the challenge and develops actively.',
      moves: 'e4 e5 Nf3 Nf6 d4 Nxe4 Bd3 d5 Nxe5 Nd7 Nxd7 Bxd7 O-O Bd6',
      notes: {
        4: 'The Steinitz Variation: White strikes in the centre at once.',
        5: 'Black takes the pawn and accepts the open position.',
        6: 'The bishop targets the e4 knight.',
        8: 'White wins the pawn back but the position simplifies.',
        11: 'Black develops the bishop and prepares to castle.',
        13: 'The final bishop development completes Black\'s setup.',
      },
      summary: 'A Steinitz Petroff: the position is simplified but balanced, with Black\'s active bishops compensating for White\'s space.',
    },
  ],
  exercise: {
    setup: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4',
    solution: 'd4',
    title: 'Strike in the Centre',
    description: 'White to play. The knight on e4 is strong; challenge the centre immediately and open lines for the pieces.',
    hints: ['Play d4 to hit the centre.', 'The d-pawn opens the c1 bishop and supports the attack.'],
  },
}));

// =====================================================================
// MIDDLEGAME (2)
// =====================================================================
lessons.push({
  id: 'minor-piece-coordination',
  title: 'Minor-Piece Coordination',
  category: 'middlegame',
  difficulty: 'intermediate',
  description: 'Learn to place knights and bishops so they support each other and control the key squares. Small improvements in piece harmony decide most quiet positions.',
  estimatedMinutes: 22,
  keyConcepts: ['Knight outposts', 'Bishop pair', 'Piece harmony', 'Central control', 'Improving the worst piece'],
  sections: [
    {
      title: 'Knight Outposts',
      content: 'A knight is strongest on a square in enemy territory that cannot be attacked by an enemy pawn. Support it with a pawn or bishop and it becomes a permanent thorn.',
      positions: [
        linePosition({
          line: ITALIAN_ND2, ply: 10,
          commentary: 'The b1 knight reroutes through d2 toward f1 or c4. This is the standard Italian knight maneuver.',
          hints: ['The knight can route through d2.', 'Nbd2 keeps the centre flexible.'],
          arrows: [{ from: 'b1', to: 'd2', color: 'blue', label: 'route' }],
          highlights: [{ square: 'd5', color: 'yellow', label: 'outpost' }],
        }),
        customPosition({
          fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7',
          expectedMove: 'Nd5',
          commentary: 'The knight on c3 can jump to d5, a protected outpost that cannot be challenged by a Black pawn.',
          hints: ['Find the square no Black pawn can attack.', 'The knight is heading for d5.'],
          arrows: [{ from: 'c3', to: 'd5', color: 'green', label: 'outpost' }],
          highlights: [{ square: 'd5', color: 'yellow' }],
        }),
      ],
    },
    {
      title: 'The Bishop Pair',
      content: 'Two bishops control both colours and shine in open positions. Keep the long diagonals open and avoid trading a bishop for a knight without a concrete reason.',
      positions: [
        linePosition({
          line: QGD, ply: 12,
          commentary: 'White completes development by placing the light-squared bishop on the long diagonal toward f7.',
          hints: ['The bishop belongs on d3.', 'It aims at the kingside.'],
          arrows: [{ from: 'f1', to: 'd3', color: 'blue' }],
          highlights: [{ square: 'f7', color: 'red', label: 'target' }],
        }),
        linePosition({
          line: KID, ply: 8,
          commentary: 'White develops the last minor piece before choosing between castling and a central advance.',
          hints: ['Develop the knight toward the centre.', 'Nf3 supports e5 and prepares castling.'],
          arrows: [{ from: 'g1', to: 'f3', color: 'blue' }],
        }),
      ],
    },
    {
      title: 'Coordination in the Centre',
      content: 'A well-coordinated army supports the centre with every piece. Before attacking, ask which piece is doing the least and improve it.',
      positions: [
        linePosition({
          line: SICILIAN, ply: 10,
          commentary: 'White develops the dark-squared bishop and prepares to castle, keeping the pieces connected despite the open d-file tension.',
          hints: ['Build the centre before castling.', 'Be3 supports d4 and prepares Qd2.'],
          arrows: [{ from: 'c1', to: 'e3', color: 'blue' }],
        }),
        linePosition({
          line: ITALIAN, ply: 12,
          commentary: 'White places the rook on the central file, supporting the e4 pawn and preparing the d4 break.',
          hints: ['A rook belongs on a central file.', 'Re1 supports e4 and the future d4.'],
          arrows: [{ from: 'f1', to: 'e1', color: 'blue' }],
          highlights: [{ square: 'e4', color: 'yellow' }],
        }),
      ],
    },
  ],
  exercises: [
    lineExercise({
      line: ITALIAN_ND2, ply: 10,
      title: 'Prepare the Outpost',
      description: 'White to play. Route the b1 knight toward the centre.',
      hints: ['The b1 knight needs a path.', 'Nbd2 is the standard maneuver.'],
    }),
    lineExercise({
      line: QGD, ply: 12,
      title: 'Develop the Bishop',
      description: 'White to play. Complete development by placing the bishop on its strongest diagonal.',
      hints: ['The bishop belongs on d3.', 'It eyes the kingside.'],
    }),
  ],
});

lessons.push({
  id: 'candidate-moves',
  title: 'Candidate Moves and Calculation',
  category: 'middlegame',
  difficulty: 'intermediate',
  description: 'Build a reliable thinking process: list two or three candidate moves, calculate forcing moves first, and verify the quiet position at the end of each line.',
  estimatedMinutes: 20,
  keyConcepts: ['Candidate moves', 'Forcing moves first', 'Calculation', 'Blunder check', 'Quiet positions'],
  sections: [
    {
      title: 'Forcing Moves First',
      content: 'Checks, captures, and threats are easiest to calculate because they limit the opponent\'s replies. Start with them, but do not stop after the opponent\'s forced response.',
      positions: [
        linePosition({
          line: TWO_KNIGHTS, ply: 12,
          commentary: 'Two candidate moves stand out: capture on c6 and develop the bishop. Calculate the forcing capture first.',
          hints: ['Take the pawn on c6.', 'The d5 pawn can capture toward the centre.'],
          arrows: [{ from: 'd5', to: 'c6', color: 'green' }],
        }),
        linePosition({
          line: TWO_KNIGHTS, ply: 8,
          commentary: 'White has two captures: ...exd5 and Nxf7. One is forcing, the other loses a piece. Calculate before choosing.',
          hints: ['Capture the d5 pawn.', 'Do not grab f7 without checking the refutation.'],
          arrows: [{ from: 'e4', to: 'd5', color: 'green' }],
        }),
      ],
    },
    {
      title: 'Checks, Captures, Threats',
      content: 'A forcing move gives the opponent few choices. Identify every check and capture, then see which one leads to a position you understand.',
      positions: [
        {'fen': '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
          expectedMove: 'Re8#',
          commentary: 'The back rank is fatally weak. The rook check covers every escape square.',
          hints: ['Look at the eighth rank.', 'The pawns trap their own king.'],
          arrows: [{ from: 'e1', to: 'e8', color: 'green' }],
          highlights: [{ square: 'g8', color: 'red', label: 'trapped' }],
        },
        { fen: '6k1/5ppp/8/8/4B3/8/5PPP/4R1K1 w - - 0 1',
          expectedMove: 'Bxh7+',
          commentary: 'The bishop sacrifice is the forcing move: it opens the h-file and drags the king into the attack.',
          hints: ['Sacrifice on h7 with check.', 'The h-file becomes a highway for the rook.'],
          arrows: [{ from: 'e4', to: 'h7', color: 'red' }],
          highlights: [{ square: 'h7', color: 'yellow' }],
        },
      ],
    },
    {
      title: 'Find the Quiet Move',
      content: 'Not every candidate is a check. A quiet developing move can be the strongest if it stops the opponent\'s plan or prepares a decisive threat.',
      positions: [
        linePosition({
          line: ITALIAN, ply: 8,
          commentary: 'White chooses between d4 and d3. The quiet d3 move keeps the centre flexible and avoids opening lines too early.',
          hints: ['Keep the centre flexible.', 'd3 supports e4 and prepares castling.'],
          arrows: [{ from: 'd2', to: 'd3', color: 'blue' }],
        }),
        linePosition({
          line: QGD, ply: 10,
          commentary: 'White has several natural moves. Developing the last knight is the cleanest way to prepare castling.',
          hints: ['Complete the development.', 'Nf3 supports the centre.'],
          arrows: [{ from: 'g1', to: 'f3', color: 'blue' }],
        }),
      ],
    },
  ],
  exercises: [
    {'fen': '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
      title: 'Find the Forcing Move',
      description: 'White to play. Calculate the most forcing candidate first.',
      expectedMoves: ['Re8#'],
      hints: ['Every check is a candidate.', 'The back rank is weak because the pawns block the king.'],
      maxMoves: 1,
    },
    lineExercise({
      line: TWO_KNIGHTS, ply: 8,
      title: 'Choose the Safe Capture',
      description: 'White to play. Two captures are available; one loses material. Pick the safe one.',
      hints: ['Take on d5, not on f7.', 'Check the opponent\'s replies.'],
    }),
  ],
});

// =====================================================================
// ENDINGS (3)
// =====================================================================
lessons.push({
  id: 'basic-mates',
  title: 'Basic Mates',
  category: 'endings',
  difficulty: 'beginner',
  description: 'Learn the mating patterns every player must know: queen and king, rook and king, and the two-bishop technique. These finish more games than any opening.',
  estimatedMinutes: 18,
  keyConcepts: ['Queen mate', 'Rook mate', 'Two bishops', 'King support', 'Stalemate avoidance'],
  sections: [
    {
      title: 'Queen and King',
      content: 'The queen alone cannot mate; the king must cover the escape squares. Put the queen next to the king only when your king protects it.',
      positions: [
        {'fen': '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1',
          expectedMove: 'Qg7#',
          commentary: 'The white king controls g7, so the queen can mate on that square without being captured.',
          hints: ['The king covers g7.', 'Mate with the queen.'],
          arrows: [{ from: 'g1', to: 'g7', color: 'green' }],
        },
        {'fen': '7k/8/5K2/8/8/8/8/4Q3 w - - 0 1',
          expectedMove: 'Qe8+',
          commentary: 'A different technique: the queen checks from the eighth rank while the king covers the escape squares.',
          hints: ['Check from behind.', 'The king still covers the kingside escape squares.'],
          arrows: [{ from: 'e1', to: 'e8', color: 'green' }],
        },
      ],
    },
    {
      title: 'Rook and King',
      content: 'The rook mates by cutting off the king, supported by its own king. The back-rank pattern is the most common version.',
      positions: [
        {'fen': '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
          expectedMove: 'Re8#',
          commentary: 'The rook checks along the eighth rank while the pawns take away every flight square.',
          hints: ['The back rank is the target.', 'The rook belongs on e8.'],
          arrows: [{ from: 'e1', to: 'e8', color: 'green' }],
        },
      ],
    },
    {
      title: 'Two Bishops',
      content: 'Two bishops can force mate without pawns, but only by driving the king to the edge. The technique takes practice; the key is coordination between the bishops and the king.',
      positions: [
        {'fen': '7k/8/5K2/8/8/8/8/2B1B3 w - - 0 1',
          commentary: 'The bishops control the long diagonals while the king restricts the black king. This is the standard two-bishop mating setup.',
        },
      ],
    },
  ],
  exercises: [
    {'fen': '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1',
      title: 'Deliver the Queen Mate',
      description: 'White to play. Use the king to cover the escape square, then mate with the queen.',
      expectedMoves: ['Qg7#'],
      hints: ['The king already covers g7.', 'Do not stalemate.'],
      maxMoves: 1,
    },
    {'fen': '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
      title: 'Back-Rank Mate',
      description: 'White to play. Finish the game with the classic back-rank pattern.',
      expectedMoves: ['Re8#'],
      hints: ['Look at the eighth rank.', 'The pawns block the king.'],
      maxMoves: 1,
    },
  ],
});

lessons.push({
  id: 'opposite-colored-bishops',
  title: 'Opposite-Colored Bishops',
  category: 'endings',
  difficulty: 'intermediate',
  description: 'When the bishops never meet, the weaker side often draws even a pawn down. Learn to build the fortress and to recognise when two passers beat the blockade.',
  estimatedMinutes: 18,
  keyConcepts: ['Fortress', 'Blockade', 'Wrong-colored bishop', 'Connected passers', 'Drawing technique'],
  sections: [
    {
      title: 'The Fortress',
      content: 'With opposite-colored bishops, the defending bishop can hold an entire wing by itself. If the pawns are blocked on the right color, the stronger king cannot enter.',
      positions: [
        {'fen': '8/8/3k4/2p5/2P5/3B4/6b1/4K3 w - - 0 1',
          expectedMove: 'Kf2',
          commentary: 'The pawns on c4 and c5 are locked. The bishops never meet, and neither king can break through.',
          hints: ['Bring the king toward the blockade.', 'Do not advance the pawn; the blockade is the drawing mechanism.'],
          arrows: [{ from: 'e1', to: 'f2', color: 'blue' }],
          highlights: [{ square: 'c5', color: 'yellow', label: 'blocked' }, { square: 'c4', color: 'green' }],
        },
        {'fen': '8/8/3k4/2p5/2P5/3B4/5b2/4K3 w - - 0 1',
          expectedMove: 'Kf1',
          commentary: 'The bishop checks the king, but stepping aside does not change the evaluation: the fortress holds.',
          hints: ['Step off the check.', 'The pawn structure is the real defensive resource.'],
          arrows: [{ from: 'e1', to: 'f1', color: 'blue' }],
        },
      ],
    },
    {
      title: 'Two Connected Passers',
      content: 'The evaluation changes when the stronger side has two connected passed pawns. Opposite-colored bishops cannot blockade two pawns on different colours.',
      positions: [
        {'fen': 'k7/8/8/8/3PP3/3B4/6b1/4K3 w - - 0 1',
          expectedMove: 'd5',
          commentary: 'The connected pawns advance, supported by the bishop. Black\'s king is too far away to stop them.',
          hints: ['Push the passed pawn.', 'The bishop defends the advance.'],
          arrows: [{ from: 'd4', to: 'd5', color: 'green' }],
          highlights: [{ square: 'd5', color: 'yellow' }, { square: 'e4', color: 'green' }],
        },
        {'fen': 'k7/1b6/8/8/3PP3/3B4/8/4K3 w - - 0 1',
          expectedMove: 'e5',
          commentary: 'The second passer advances. The bishop on b7 is too far away to stop both pawns.',
          hints: ['Advance the other passer.', 'The pawns cannot both be stopped.'],
          arrows: [{ from: 'e4', to: 'e5', color: 'green' }],
        },
      ],
    },
    {
      title: 'Practical Technique',
      content: 'Keep the pawns on opposite colors, activate the king, and avoid fixed structures where your bishop is the wrong piece for the blockade. In a draw, the defending king stays in front of the passers.',
      positions: [
        {'fen': '8/8/3k4/2p5/2P5/3B4/6b1/4K3 w - - 0 1',
          commentary: 'A model drawing setup: the blockade is solid, the bishop is active, and the black king is ready to oppose the white king.',
          highlights: [{ square: 'c5', color: 'yellow', label: 'blockade' }],
        },
      ],
    },
  ],
  exercises: [
    {'fen': '8/8/3k4/2p5/2P5/3B4/6b1/4K3 w - - 0 1',
      title: 'Hold the Fortress',
      description: 'White to play. The position is a draw; choose a move that keeps the blockade intact.',
      expectedMoves: ['Kf2'],
      hints: ['Do not advance the pawn.', 'The king can shuffle without breaking the fortress.'],
      maxMoves: 1,
    },
    {'fen': 'k7/8/8/8/3PP3/3B4/6b1/4K3 w - - 0 1',
      title: 'Push the Passers',
      description: 'White to play. The connected passers decide the game. Find the correct advance.',
      expectedMoves: ['d5'],
      hints: ['The e4 pawn supports the d5 advance.', 'Push the pawn that is protected.'],
      maxMoves: 1,
    },
  ],
});

lessons.push({
  id: 'queen-vs-pawn',
  title: 'Queen vs Pawn',
  category: 'endings',
  difficulty: 'intermediate',
  description: 'A single queen can stop a pawn on the seventh rank, but only with precise checks and king support. Learn the technique and avoid the stalemate traps.',
  estimatedMinutes: 16,
  keyConcepts: ['Checks from behind', 'Pawn on the seventh', 'Stalemate', 'King support', 'Promotion square'],
  sections: [
    {
      title: 'Stop the Pawn',
      content: 'The queen halts a running pawn by checking from the side or from behind. Do not block the pawn with the queen; keep checking until your king arrives.',
      positions: [
        {'fen': '8/8/8/8/8/5P2/5Q1p/K6k w - - 0 1',
          expectedMove: 'Qf1+',
          commentary: 'The black pawn is one move from promotion. The queen checks along the first rank, stopping the pawn without stalemate.',
          hints: ['Check the king from the side.', 'Do not capture the pawn if it allows promotion.'],
          arrows: [{ from: 'f2', to: 'f1', color: 'green' }],
          highlights: [{ square: 'h2', color: 'red', label: 'promotes' }],
        },
        {'fen': '7k/8/5K2/8/8/8/8/4Q3 w - - 0 1',
          expectedMove: 'Qe8+',
          commentary: 'The king is trapped on the edge. The queen checks from behind while the white king covers the escape squares.',
          hints: ['Check from behind.', 'Keep the king on the edge.'],
          arrows: [{ from: 'e1', to: 'e8', color: 'green' }],
        },
      ],
    },
    {
      title: 'Avoid Stalemate',
      content: 'With a queen, the most common mistake is stalemate. Always leave the opponent a legal move until every escape square is controlled.',
      positions: [
        {'fen': '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1',
          expectedMove: 'Qg7#',
          commentary: 'The king protects g7, so the queen mates instead of stalemating. This is the safest way to finish.',
          hints: ['The king covers g7.', 'Mate, not stalemate.'],
          arrows: [{ from: 'g1', to: 'g7', color: 'green' }],
        },
        {'fen': '7k/4Q3/5K2/8/8/8/8/8 w - - 0 1',
          expectedMove: 'Qg7#',
          commentary: 'Again the king covers the mating square. The queen delivers mate without giving the king a free move.',
          hints: ['Find the protected mating square.', 'The king is the key piece.'],
          arrows: [{ from: 'e7', to: 'g7', color: 'green' }],
        },
      ],
    },
    {
      title: 'King Support',
      content: 'The queen cannot win without the king. March the king toward the pawn, use the queen to gain time, and only then capture or mate.',
      positions: [
        {'fen': '8/8/8/8/8/5P2/5Q1p/K6k w - - 0 1',
          commentary: 'The white king is far away, but the queen can hold the pawn indefinitely. Bring the king before attempting to win it.',
          highlights: [{ square: 'a1', color: 'blue', label: 'king' }, { square: 'h2', color: 'red' }],
        },
      ],
    },
  ],
  exercises: [
    {'fen': '8/8/8/8/8/5P2/5Q1p/K6k w - - 0 1',
      title: 'Stop the Runner',
      description: 'White to play. The h2 pawn is about to promote. Find the checking move that stops it.',
      expectedMoves: ['Qf1+'],
      hints: ['Check from the side.', 'Keep the king on the edge.'],
      maxMoves: 1,
    },
    {'fen': '7k/4Q3/5K2/8/8/8/8/8 w - - 0 1',
      title: 'Finish Without Stalemate',
      description: 'White to play. Deliver mate without giving the black king a legal move.',
      expectedMoves: ['Qg7#'],
      hints: ['The king protects g7.', 'Mate on the protected square.'],
      maxMoves: 1,
    },
  ],
});

// =====================================================================
// FUNDAMENTALS (2)
// =====================================================================
lessons.push({
  id: 'chess-notation',
  title: 'Reading and Writing Chess Notation',
  category: 'fundamentals',
  difficulty: 'beginner',
  description: 'Learn to read algebraic notation so every lesson, book, and game record becomes usable. Files, ranks, pieces, captures, checks, and castling are all covered.',
  estimatedMinutes: 15,
  keyConcepts: ['Files and ranks', 'Piece letters', 'Captures and checks', 'Castling notation', 'Reading a score'],
  sections: [
    {
      title: 'Files, Ranks and Squares',
      content: 'Files are labelled a to h from White\'s left; ranks are numbered 1 to 8 from White\'s side. Every square has one name, such as e4 or g7.',
      positions: [
        {'fen': 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          expectedMove: 'e4',
          commentary: 'White plays the pawn in front of the king two squares: e2-e4, written simply as e4.',
          hints: ['Move the king\'s pawn two squares.', 'The destination square is e4.'],
          arrows: [{ from: 'e2', to: 'e4', color: 'green' }],
          highlights: [{ square: 'e4', color: 'yellow', label: 'e4' }],
        },
        {'fen': 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          expectedMove: 'Nf3',
          commentary: 'The knight on g1 jumps to f3. Knight moves use the letter N, so this is written Nf3.',
          hints: ['Develop the knight toward the centre.', 'The destination is f3.'],
          arrows: [{ from: 'g1', to: 'f3', color: 'green' }],
        },
      ],
    },
    {
      title: 'Pieces, Captures and Checks',
      content: 'Each piece has a letter: K, Q, R, B, N (pawn moves have no letter). A capture adds x, and a check adds +. Mate adds #.',
      positions: [
        linePosition({
          line: ITALIAN, ply: 4,
          commentary: 'The bishop moves to c4, written Bc4. It eyes f7, the weakest square in Black\'s camp.',
          hints: ['Develop the bishop to c4.', 'The move is written Bc4.'],
          arrows: [{ from: 'f1', to: 'c4', color: 'green' }],
          highlights: [{ square: 'f7', color: 'red', label: 'target' }],
        }),
        {'fen': 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 3',
          expectedMove: 'Bxf7+',
          commentary: 'The bishop captures on f7 with check. The move is written Bxf7+: B, capture x, destination f7, check +.',
          hints: ['Capture on f7 with the bishop.', 'The king is on e8; the move gives check.'],
          arrows: [{ from: 'c4', to: 'f7', color: 'red' }],
        },
      ],
    },
    {
      title: 'Castling and Special Moves',
      content: 'Castling is written O-O (kingside) or O-O-O (queenside). Promotion adds =Q, =R, =B, or =N. En passant is usually written like a normal capture.',
      positions: [
        linePosition({
          line: ITALIAN, ply: 10,
          commentary: 'White castles kingside. The move is written O-O: the king goes two squares toward the rook, and the rook jumps over.',
          hints: ['Castle kingside.', 'The notation is O-O.'],
          arrows: [{ from: 'e1', to: 'g1', color: 'green' }],
        }),
        {'fen': '8/P7/8/8/8/8/8/4K2k w - - 0 1',
          expectedMove: 'a8=Q+',
          commentary: 'The pawn reaches the last rank and promotes to a queen: a8=Q+. The plus sign records the check.',
          hints: ['Push the pawn to a8.', 'Promote to the strongest piece.'],
          arrows: [{ from: 'a7', to: 'a8', color: 'green' }],
        },
      ],
    },
  ],
  exercises: [
    {'fen': 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      title: 'Write e4',
      description: 'White to play. Make the move written e4.',
      expectedMoves: ['e4'],
      hints: ['The king\'s pawn moves two squares.', 'The destination is e4.'],
      maxMoves: 1,
    },
    lineExercise({
      line: ITALIAN, ply: 4,
      title: 'Find Bc4',
      description: 'White to play. Develop the bishop to the square named in Bc4.',
      hints: ['The bishop starts on f1.', 'The destination is c4.'],
    }),
    lineExercise({
      line: ITALIAN, ply: 10,
      title: 'Read O-O',
      description: 'White to play. Make the castling move written O-O.',
      hints: ['Castle kingside.', 'The king goes to g1.'],
    }),
  ],
});

lessons.push({
  id: 'thinking-process',
  title: 'A Reliable Thinking Process',
  category: 'fundamentals',
  difficulty: 'intermediate',
  description: 'Replace impulsive moves with a repeatable checklist: checks, captures, threats, candidate moves, calculation, and a final blunder check.',
  estimatedMinutes: 18,
  keyConcepts: ['Checks and captures', 'Candidate moves', 'Calculation', 'Blunder check', 'Time management'],
  sections: [
    {
      title: 'Checks, Captures, Threats',
      content: 'Start every move by scanning forcing moves: checks, captures, and threats. They are the easiest to calculate and the most likely to change the position.',
      positions: [
        {'fen': '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
          expectedMove: 'Re8#',
          commentary: 'The rook check is the most forcing candidate. Scan it first and the mate appears immediately.',
          hints: ['Find the check.', 'The back rank is weak.'],
          arrows: [{ from: 'e1', to: 'e8', color: 'green' }],
        },
        {'fen': '6k1/5ppp/8/8/4B3/8/5PPP/4R1K1 w - - 0 1',
          expectedMove: 'Bxh7+',
          commentary: 'The bishop sacrifice is forcing: the king must react, and the open h-file follows.',
          hints: ['Sacrifice with check.', 'Open the h-file.'],
          arrows: [{ from: 'e4', to: 'h7', color: 'red' }],
        },
      ],
    },
    {
      title: 'Candidate Moves',
      content: 'List two or three reasonable moves before calculating. Comparing candidates prevents tunnel vision and helps you find the move that meets the opponent\'s threat.',
      positions: [
        linePosition({
          line: ITALIAN, ply: 6,
          commentary: 'White can play c3, d3, or Nc3. Each supports the centre differently; c3 prepares the d4 break.',
          hints: ['Prepare the central break.', 'c3 supports d4.'],
          arrows: [{ from: 'c2', to: 'c3', color: 'blue' }],
        }),
        linePosition({
          line: ITALIAN, ply: 12,
          commentary: 'White chooses between Re1 and d4. The rook move supports e4 and keeps the centre flexible.',
          hints: ['Put the rook on the central file.', 'Re1 supports e4.'],
          arrows: [{ from: 'f1', to: 'e1', color: 'blue' }],
        }),
      ],
    },
    {
      title: 'The Blunder Check',
      content: 'Before you play the move, ask what the opponent can do. Look for checks, captures, and threats against you. Most lost games come from skipping this last step.',
      positions: [
        {'fen': 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
          expectedMove: 'Nxd4',
          commentary: 'Nxe5? is the Blackburne Shilling trap: ...Qg5 wins the knight. Trade on d4 instead and keep the position sound.',
          hints: ['Do not grab e5.', 'Trade the attacked knight on d4.'],
          arrows: [{ from: 'f3', to: 'd4', color: 'green' }],
          highlights: [{ square: 'g5', color: 'red', label: 'trap' }],
        },
        linePosition({
          line: ITALIAN, ply: 8,
          commentary: 'Before playing d4, White checks that the pawn is defended and that Black cannot win material with a tactic.',
          hints: ['Keep the centre flexible.', 'd3 is safe.'],
          arrows: [{ from: 'd2', to: 'd3', color: 'blue' }],
        }),
      ],
    },
  ],
  exercises: [
    {'fen': '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
      title: 'Scan the Forcing Moves',
      description: 'White to play. Use the checklist: checks first.',
      expectedMoves: ['Re8#'],
      hints: ['Every check is a candidate.', 'The back rank is the target.'],
      maxMoves: 1,
    },
    {'fen': 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      title: 'Pass the Blunder Check',
      description: 'White to play. Nxe5? is the famous Blackburne Shilling trap; choose the safe move instead.',
      expectedMoves: ['Nxd4'],
      hints: ['Nxe5? allows ...Qg5.', 'Trade the attacked knight on d4.'],
      maxMoves: 1,
    },
  ],
});

// =====================================================================
// WRITE AND VALIDATE
// =====================================================================
const ids = new Set();
let failures = 0;
for (const lesson of lessons) {
  if (ids.has(lesson.id)) throw new Error(`Duplicate lesson id: ${lesson.id}`);
  ids.add(lesson.id);
  for (const exercise of lesson.exercises || []) {
    if (!exercise.targetColor) {
      exercise.targetColor = exercise.fen.split(' ')[1] === 'b' ? 'b' : 'w';
    }
  }
  const errors = checkLesson(lesson);
  if (errors.length) {
    failures++;
    console.error(`\n${lesson.id}`);
    for (const error of errors) console.error(`  - ${error}`);
  }
}

if (failures) {
  console.error(`\n${failures} generated lesson(s) failed validation; nothing written.`);
  process.exit(1);
}

for (const lesson of lessons) {
  const json = JSON.stringify(lesson, null, 2) + '\n';
  if (!DRY) {
    fs.writeFileSync(path.join(FRONTEND_DIR, `${lesson.id}.json`), json);
    fs.writeFileSync(path.join(BACKEND_DIR, `${lesson.id}.json`), json);
  }
}

console.log(`${DRY ? 'Would write' : 'Wrote'} ${lessons.length} lesson(s): ${lessons.map((l) => l.id).join(', ')}`);
