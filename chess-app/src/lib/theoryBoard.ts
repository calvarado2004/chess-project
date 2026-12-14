// Lesson-board helpers: turn a lesson FEN into a real game state, resolve
// expected moves written in SAN or UCI, and apply moves with correct
// castling / en-passant / promotion / clock handling.
//
// The main game hook is intentionally not reused: lesson boards are static
// positions with no clocks or WebSocket, and they must accept moves for the
// side the lesson is teaching even when the FEN's turn flag says otherwise.

import {
  EMPTY,
  PIECE_TYPE,
  FILES,
  RANKS,
  isWhite,
  cloneState,
  getAllLegalMoves,
  applyMoveToBoard,
  isInCheck,
} from '../engine';
import type { ChessMove, Coord, GameContext, GameStatus } from '../engine';

export interface BoardArrow {
  from: string;
  to: string;
  color?: 'blue' | 'green' | 'red' | 'yellow';
  label?: string;
}

export interface BoardHighlight {
  square: string;
  color?: 'blue' | 'green' | 'red' | 'yellow';
  label?: string;
}

export type BoardOrientation = 'white' | 'black';

const SQUARE_RE = /^[a-h][1-8]$/;
const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export function isSquare(square: unknown): square is string {
  return typeof square === 'string' && SQUARE_RE.test(square);
}

export function squareToCoord(square: string): Coord {
  if (!isSquare(square)) {
    throw new Error(`Invalid square: ${square}`);
  }
  return {
    row: 8 - parseInt(square[1], 10),
    col: square.charCodeAt(0) - 97,
  };
}

export function coordToSquare(coord: Coord): string {
  return `${FILES[coord.col]}${RANKS[coord.row]}`;
}

export function moveToUci(move: ChessMove): string {
  return `${coordToSquare(move.from)}${coordToSquare(move.to)}${move.promotion || ''}`;
}

export function movesEqual(a: ChessMove, b: ChessMove): boolean {
  return (
    a.from.row === b.from.row &&
    a.from.col === b.from.col &&
    a.to.row === b.to.row &&
    a.to.col === b.to.col &&
    (a.promotion || '') === (b.promotion || '')
  );
}

function deriveStatus(state: GameContext): GameStatus {
  const legal = getAllLegalMoves(state, state.turn);
  const inCheck = isInCheck(state.board, state.turn);
  if (legal.length === 0) return inCheck ? 'checkmate' : 'stalemate';
  return inCheck ? 'check' : 'normal';
}

// ===================== FEN =====================
export function parseFEN(fen: string): GameContext {
  if (typeof fen !== 'string' || !fen.trim()) {
    throw new Error('Empty FEN');
  }
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) {
    throw new Error(`FEN needs at least 4 fields: ${fen}`);
  }

  const ranks = parts[0].split('/');
  if (ranks.length !== 8) {
    throw new Error(`FEN needs 8 ranks: ${fen}`);
  }

  const board: number[][] = [];
  for (const rank of ranks) {
    const row: number[] = [];
    for (const ch of rank) {
      if (/\d/.test(ch)) {
        const n = parseInt(ch, 10);
        if (n < 1 || n > 8) throw new Error(`Bad FEN digit: ${ch}`);
        for (let i = 0; i < n; i++) row.push(EMPTY);
      } else {
        const isWhitePiece = ch === ch.toUpperCase();
        const type = ch.toLowerCase();
        const map: Record<string, number> = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
        const base = map[type];
        if (!base) throw new Error(`Bad FEN piece: ${ch}`);
        row.push(isWhitePiece ? base : base + 6);
      }
    }
    if (row.length !== 8) {
      throw new Error(`FEN rank spans ${row.length} squares: ${rank}`);
    }
    board.push(row);
  }

  const turn = parts[1] === 'b' ? 'b' : 'w';
  const castling = parts[2] || '-';
  const ep = parts[3] || '-';

  const state: GameContext = {
    board,
    turn,
    selectedSquare: null,
    legalMovesForSelected: [],
    lastMove: null,
    moveHistory: [],
    capturedByWhite: [],
    capturedByBlack: [],
    gameOver: false,
    gameStatus: 'normal',
    enPassantTarget: null,
    castlingRights: {
      wK: castling.includes('K'),
      wQ: castling.includes('Q'),
      bK: castling.includes('k'),
      bQ: castling.includes('q'),
    },
    halfmoveClock: parseInt(parts[4] || '0', 10) || 0,
    fullmoveNumber: parseInt(parts[5] || '1', 10) || 1,
  };

  if (ep !== '-' && SQUARE_RE.test(ep)) {
    state.enPassantTarget = squareToCoord(ep);
  }

  state.gameStatus = deriveStatus(state);
  state.gameOver = state.gameStatus === 'checkmate' || state.gameStatus === 'stalemate';
  return state;
}

// ===================== SAN =====================
function samePieceType(a: number, b: number): boolean {
  return PIECE_TYPE[a] === PIECE_TYPE[b];
}

// Generate SAN for a legal move in `state` (the position before the move).
export function moveToSAN(state: GameContext, move: ChessMove): string {
  const piece = state.board[move.from.row][move.from.col];
  if (piece === EMPTY) return moveToUci(move);
  const type = PIECE_TYPE[piece];
  const capture = state.board[move.to.row][move.to.col] !== EMPTY || move.enPassant === true;
  const target = coordToSquare(move.to);
  const promotion = move.promotion ? `=${move.promotion.toUpperCase()}` : '';

  let san: string;
  if (move.castle === 'K') {
    san = 'O-O';
  } else if (move.castle === 'Q') {
    san = 'O-O-O';
  } else if (type === 'p') {
    san = capture ? `${coordToSquare(move.from)[0]}x${target}` : target;
    san += promotion;
  } else {
    const letter = type.toUpperCase();
    // Disambiguate against another legal move of the same piece type to the
    // same target square.
    const rivals = getAllLegalMoves(state, state.turn).filter(
      (m) =>
        m.to.row === move.to.row &&
        m.to.col === move.to.col &&
        !(m.from.row === move.from.row && m.from.col === move.from.col) &&
        samePieceType(state.board[m.from.row][m.from.col], piece),
    );
    let disambiguation = '';
    if (rivals.length > 0) {
      const sameFile = rivals.some((m) => m.from.col === move.from.col);
      const sameRank = rivals.some((m) => m.from.row === move.from.row);
      if (!sameFile) {
        disambiguation = coordToSquare(move.from)[0];
      } else if (!sameRank) {
        disambiguation = coordToSquare(move.from)[1];
      } else {
        disambiguation = coordToSquare(move.from);
      }
    }
    san = `${letter}${disambiguation}${capture ? 'x' : ''}${target}${promotion}`;
  }

  const after = cloneState(state);
  applyMoveToBoard(after.board, move);
  after.turn = after.turn === 'w' ? 'b' : 'w';
  after.enPassantTarget = null;
  after.castlingRights = { wK: false, wQ: false, bK: false, bQ: false };
  const status = deriveStatus(after);
  if (status === 'checkmate') san += '#';
  else if (status === 'check') san += '+';
  return san;
}

// ===================== Expected-move resolution =====================
function normalizeSan(expected: string): string {
  return expected
    .trim()
    .replace(/\s+/g, '')
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .replace(/[!?]+/g, '')
    .replace(/e\.p\./i, '')
    .replace(/[+#]+$/g, '');
}

function legalMovesFor(state: GameContext, color: 'w' | 'b'): ChessMove[] {
  // getLegalMoves works from the board, not the turn flag, so lessons can
  // teach either side even when the stored FEN says the other side is to move.
  return getAllLegalMoves(state, color);
}

export function resolveExpectedMove(
  state: GameContext,
  expected: string | undefined | null,
  color: 'w' | 'b' = state.turn,
): ChessMove | null {
  if (!expected || typeof expected !== 'string') return null;
  const raw = expected.trim();
  const moves = legalMovesFor(state, color);
  if (moves.length === 0) return null;

  // UCI / long algebraic first: e2e4, e7e8q, e1g1.
  const compact = raw.replace(/[\s-]/g, '');
  if (UCI_RE.test(compact)) {
    const from = squareToCoord(compact.slice(0, 2));
    const to = squareToCoord(compact.slice(2, 4));
    const promotion = compact.length > 4 ? compact[4] : undefined;
    const matches = moves.filter(
      (m) =>
        m.from.row === from.row &&
        m.from.col === from.col &&
        m.to.row === to.row &&
        m.to.col === to.col &&
        (!promotion || (m.promotion || '').toLowerCase() === promotion),
    );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      return matches.find((m) => (m.promotion || '') === 'q') || matches[0];
    }
    return null;
  }

  const san = normalizeSan(raw);
  if (san === 'O-O' || san === 'O-O-O') {
    return (
      moves.find((m) => (san === 'O-O' ? m.castle === 'K' : m.castle === 'Q')) || null
    );
  }

  let core = san;
  let promotion: string | undefined;
  // Promotion suffix: e8=Q or the compact e8Q form. Do not mistake the piece
  // letter of Nf3/Bg5 for a promotion.
  const promoMatch = core.match(/^(.*?[a-h][1-8])=?([QRBN])$/i);
  if (promoMatch) {
    core = promoMatch[1];
    promotion = promoMatch[2].toLowerCase();
  }
  const coreTarget = core.match(/([a-h][1-8])$/);
  if (!coreTarget) return null;
  const to = squareToCoord(coreTarget[1]);
  let body = core.slice(0, -2);
  const capture = body.includes('x');
  body = body.replace('x', '');

  let type: string;
  let disambiguation = '';
  if (/^[KQRBN]/.test(body)) {
    type = body[0].toLowerCase();
    disambiguation = body.slice(1);
  } else {
    type = 'p';
    disambiguation = body;
  }

  const matches = moves.filter((m) => {
    const piece = state.board[m.from.row][m.from.col];
    if (PIECE_TYPE[piece] !== type) return false;
    if (m.to.row !== to.row || m.to.col !== to.col) return false;
    const isCapture =
      state.board[m.to.row][m.to.col] !== EMPTY || m.enPassant === true;
    if (capture !== isCapture) return false;
    if (promotion && (m.promotion || '') !== promotion) return false;
    if (disambiguation) {
      const from = coordToSquare(m.from);
      if (disambiguation.length === 2) {
        if (disambiguation !== from) return false;
      } else if (/^[a-h]$/.test(disambiguation)) {
        if (!from.startsWith(disambiguation)) return false;
      } else if (/^[1-8]$/.test(disambiguation)) {
        if (!from.endsWith(disambiguation)) return false;
      } else {
        return false;
      }
    } else if (type === 'p' && capture) {
      // A pawn capture written without a file (rare) is ambiguous; keep all
      // candidates and let the uniqueness check below reject it.
    }
    return true;
  });

  if (matches.length === 1) return matches[0];
  if (matches.length > 1 && type === 'p' && !capture) {
    // Pawns on different files can never both move to the same square, so a
    // multi-match here means the SAN was ambiguous; refuse to guess.
    return null;
  }
  return null;
}

export function resolveExpectedMoves(
  state: GameContext,
  candidates: string[] | undefined | null,
  color: 'w' | 'b' = state.turn,
): ChessMove[] {
  const out: ChessMove[] = [];
  for (const candidate of candidates || []) {
    const move = resolveExpectedMove(state, candidate, color);
    if (move && !out.some((m) => movesEqual(m, move))) out.push(move);
  }
  return out;
}

export function expectedMoveSan(
  state: GameContext,
  expected: string | undefined | null,
  color: 'w' | 'b' = state.turn,
): string | null {
  const move = resolveExpectedMove(state, expected, color);
  return move ? moveToSAN(state, move) : null;
}

// ===================== Applying a move =====================
function updateCastlingRights(state: GameContext, move: ChessMove, piece: number): void {
  const moveColor = isWhite(piece) ? 'w' : 'b';
  const type = PIECE_TYPE[piece];
  if (type === 'k') {
    if (moveColor === 'w') {
      state.castlingRights.wK = false;
      state.castlingRights.wQ = false;
    } else {
      state.castlingRights.bK = false;
      state.castlingRights.bQ = false;
    }
  }
  if (type === 'r') {
    const from = coordToSquare(move.from);
    if (from === 'a1') state.castlingRights.wQ = false;
    if (from === 'h1') state.castlingRights.wK = false;
    if (from === 'a8') state.castlingRights.bQ = false;
    if (from === 'h8') state.castlingRights.bK = false;
  }
  // A rook captured on its original square removes that castling right.
  const to = coordToSquare(move.to);
  if (to === 'a1') state.castlingRights.wQ = false;
  if (to === 'h1') state.castlingRights.wK = false;
  if (to === 'a8') state.castlingRights.bQ = false;
  if (to === 'h8') state.castlingRights.bK = false;
}

export function applyLessonMove(state: GameContext, move: ChessMove): GameContext {
  const next = cloneState(state);
  const piece = next.board[move.from.row][move.from.col];
  if (piece === EMPTY) return next;

  const capturedPiece = move.enPassant
    ? next.board[move.to.row + (isWhite(piece) ? 1 : -1)][move.to.col]
    : next.board[move.to.row][move.to.col];

  const san = moveToSAN(next, move);
  applyMoveToBoard(next.board, move);

  if (capturedPiece !== EMPTY) {
    if (isWhite(piece)) next.capturedByWhite.push(capturedPiece);
    else next.capturedByBlack.push(capturedPiece);
  }

  updateCastlingRights(next, move, piece);

  const isPawn = PIECE_TYPE[piece] === 'p';
  next.enPassantTarget =
    isPawn && Math.abs(move.to.row - move.from.row) === 2
      ? { row: (move.to.row + move.from.row) / 2, col: move.from.col }
      : null;

  next.halfmoveClock = isPawn || capturedPiece !== EMPTY ? 0 : next.halfmoveClock + 1;
  if (next.turn === 'b') next.fullmoveNumber += 1;
  next.turn = next.turn === 'w' ? 'b' : 'w';
  next.lastMove = move;
  next.selectedSquare = null;
  next.legalMovesForSelected = [];
  next.moveHistory.push(san);
  next.gameStatus = deriveStatus(next);
  next.gameOver = next.gameStatus === 'checkmate' || next.gameStatus === 'stalemate';
  return next;
}

export function pieceAt(state: GameContext, square: string): number {
  const { row, col } = squareToCoord(square);
  return state.board[row][col];
}

export function arrowsForMove(
  move: ChessMove,
  color: BoardArrow['color'] = 'green',
  label?: string,
): BoardArrow {
  return {
    from: coordToSquare(move.from),
    to: coordToSquare(move.to),
    color,
    ...(label ? { label } : {}),
  };
}

// ===================== Progress =====================
export function encodePackedPosition(section: number, position: number): number {
  return Math.max(0, section) * 10 + Math.max(0, position);
}

export function decodePackedPosition(index: number): { section: number; position: number } {
  const safe = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  return { section: Math.floor(safe / 10), position: safe % 10 };
}

export interface LessonLike {
  sections: Array<{ positions: unknown[] }>;
  exercises?: unknown[];
}

export function lessonPositionCount(lesson: LessonLike): number {
  return (lesson.sections || []).reduce((sum, s) => sum + (s.positions?.length || 0), 0);
}

export function lessonExerciseCount(lesson: LessonLike): number {
  return (lesson.exercises || []).length;
}

// Convert a stored sequential position index back into a section/position
// that exists in the lesson. Older builds stored a packed section*10+position
// value; interpreting it as sequential still lands near the right place, and
// this clamps instead of crashing after content edits.
export function resumePosition(
  lesson: LessonLike,
  positionIndex: number | undefined,
): { section: number; position: number } {
  const sections = lesson.sections || [];
  if (sections.length === 0) return { section: 0, position: 0 };
  const total = lessonPositionCount(lesson);
  if (total === 0) return { section: 0, position: 0 };
  const safe = Math.max(0, Math.min(
    Number.isFinite(positionIndex) ? Math.floor(positionIndex as number) : 0,
    total - 1,
  ));
  let remaining = safe;
  for (let section = 0; section < sections.length; section++) {
    const count = sections[section].positions.length;
    if (remaining < count) return { section, position: remaining };
    remaining -= count;
  }
  const last = sections.length - 1;
  return { section: last, position: Math.max(0, sections[last].positions.length - 1) };
}

export function lessonProgressPercent(
  lesson: LessonLike,
  progress: { completed?: boolean; lastPositionIndex?: number } | undefined,
): number {
  const total = lessonPositionCount(lesson);
  if (!progress || total === 0) return 0;
  if (progress.completed) return 100;
  const { section, position } = resumePosition(lesson, progress.lastPositionIndex);
  const before = (lesson.sections || [])
    .slice(0, section)
    .reduce((sum, s) => sum + s.positions.length, 0);
  return Math.min(100, Math.round(((before + position + 1) / total) * 100));
}
