// ===================== Piece IDs =====================
export const EMPTY = 0;
export const W_PAWN = 1, W_KNIGHT = 2, W_BISHOP = 3, W_ROOK = 4, W_QUEEN = 5, W_KING = 6;
export const B_PAWN = 7, B_KNIGHT = 8, B_BISHOP = 9, B_ROOK = 10, B_QUEEN = 11, B_KING = 12;

// ===================== Piece Unicode =====================
export const PIECE_UNICODE: Record<number, string> = {
  [W_KING]:   '\u265A', [W_QUEEN]:  '\u265B', [W_ROOK]:   '\u265C',
  [W_BISHOP]: '\u265D', [W_KNIGHT]: '\u265E', [W_PAWN]:   '\u265F',
  [B_KING]:   '\u265A', [B_QUEEN]:  '\u265B', [B_ROOK]:   '\u265C',
  [B_BISHOP]: '\u265D', [B_KNIGHT]: '\u265E', [B_PAWN]:   '\u265F',
};

// ===================== Piece SVG filenames =====================
export const PIECE_SVG: Record<number, string> = {
  [W_PAWN]:   'staunty/whitePawn.svg',  [W_KNIGHT]: 'staunty/whiteKnight.svg',
  [W_BISHOP]: 'staunty/whiteBishop.svg', [W_ROOK]:   'staunty/whiteRook.svg',
  [W_QUEEN]:  'staunty/whiteQueen.svg',  [W_KING]:   'staunty/whiteKing.svg',
  [B_PAWN]:   'staunty/blackPawn.svg',  [B_KNIGHT]: 'staunty/blackKnight.svg',
  [B_BISHOP]: 'staunty/blackBishop.svg', [B_ROOK]:   'staunty/blackRook.svg',
  [B_QUEEN]:  'staunty/blackQueen.svg',  [B_KING]:   'staunty/blackKing.svg',
};

export const PIECE_TYPE: Record<number, string> = {
  [W_PAWN]: 'p', [W_KNIGHT]: 'n', [W_BISHOP]: 'b', [W_ROOK]: 'r', [W_QUEEN]: 'q', [W_KING]: 'k',
  [B_PAWN]: 'p', [B_KNIGHT]: 'n', [B_BISHOP]: 'b', [B_ROOK]: 'r', [B_QUEEN]: 'q', [B_KING]: 'k',
};

export const PIECE_VALUE: Record<number, number> = {
  [W_PAWN]: 1, [W_KNIGHT]: 3, [W_BISHOP]: 3, [W_ROOK]: 5, [W_QUEEN]: 9, [W_KING]: 0,
  [B_PAWN]: 1, [B_KNIGHT]: 3, [B_BISHOP]: 3, [B_ROOK]: 5, [B_QUEEN]: 9, [B_KING]: 0,
};

// ===================== Helpers =====================
export function isWhite(p: number): boolean { return p >= W_PAWN && p <= W_KING; }
export function isBlack(p: number): boolean { return p >= B_PAWN && p <= B_KING; }
export function colorOf(p: number): 'w' | 'b' | null {
  if (isWhite(p)) return 'w';
  if (isBlack(p)) return 'b';
  return null;
}
export function isFriendly(p: number, c: 'w' | 'b'): boolean { return c === 'w' ? isWhite(p) : isBlack(p); }
export function isEnemy(p: number, c: 'w' | 'b'): boolean { return c === 'w' ? isBlack(p) : isWhite(p); }

// ===================== Coordinates =====================
export const FILES = ['a','b','c','d','e','f','g','h'] as const;
export const RANKS = ['8','7','6','5','4','3','2','1'] as const;

export interface Coord { row: number; col: number; }

export function rowColToFileRank(row: number, col: number): string {
  return FILES[col] + RANKS[row];
}

export function fileRankToRowCol(sq: string): Coord {
  const f = sq.charCodeAt(0) - 97;
  const r = 8 - parseInt(sq[1], 10);
  return { row: r, col: f };
}

// ===================== Move =====================
export interface ChessMove {
  from: Coord;
  to: Coord;
  promotion?: string;
  castle?: 'K' | 'Q';
  enPassant?: boolean;
}

// ===================== Game Status =====================
export type GameStatus =
  | 'normal'
  | 'check'
  | 'checkmate'
  | 'stalemate'
  | 'white_time_win'
  | 'black_time_win';

// ===================== Castling Rights =====================
export interface CastlingRights {
  wK: boolean; wQ: boolean;
  bK: boolean; bQ: boolean;
}

// ===================== Engine =====================
export type EngineStatus = 'unavailable' | 'ready' | 'thinking' | 'analyzing' | 'error';
export type EngineEvalType = 'cp' | 'mate';

export interface EngineEval {
  type: EngineEvalType;
  whiteValue: number;
}

export type EngineRequestType = null | 'analysis' | 'move';

export interface EngineConfig {
  skill: number;
  elo: number;
  uciElo?: number;
  movetime: number;
  searchDepth?: number;
  candidateMoveCount: number;
  maxCandidateLossCp: number;
  randomMoveChance: number;
  /** Patricia uses Skill_Level 1-21 instead of UCI_Elo. */
  patriciaSkill?: number;
}

export type EngineId = 'stockfish' | 'patricia';

export const ENGINE_NAMES: Record<EngineId, string> = {
  stockfish: 'Stockfish 19',
  patricia: 'Patricia 5.1',
};

export const ENGINE_URLS: Record<EngineId, string> = {
  stockfish: '/engines/stockfish/stockfish-19-lite-single.js',
  patricia: '/engines/patricia/5.1-single-3/worker.js',
};

// Analysis always uses Stockfish, even when Patricia is the play engine, so
// the evaluation bar stays calibrated.
export const ANALYSIS_ENGINE_URL = ENGINE_URLS.stockfish;

export const STOCKFISH_ELO_LEVELS = Array.from(
  { length: 20 },
  (_, index) => 500 + index * 100,
);

export const STRENGTH_MAP: Record<string, EngineConfig> = Object.fromEntries(
  STOCKFISH_ELO_LEVELS.map((elo) => {
    const normalized = (elo - 500) / (2400 - 500);
    const belowNativeLimit = elo < 1320;
    return [
      `elo-${elo}`,
      {
        skill: Math.round(normalized * 20),
        elo,
        uciElo: belowNativeLimit ? undefined : elo,
        movetime: Math.round(120 + normalized * 880),
        searchDepth: belowNativeLimit ? Math.max(1, Math.round((elo - 500) / 220) + 1) : undefined,
        candidateMoveCount: belowNativeLimit ? Math.max(2, Math.min(5, 5 - Math.floor((elo - 500) / 250))) : 1,
        maxCandidateLossCp: belowNativeLimit ? Math.max(35, Math.round(160 - ((elo - 500) / 820) * 125)) : 0,
        randomMoveChance: belowNativeLimit ? Math.max(0.08, Math.round((0.45 - ((elo - 500) / 800) * 0.37) * 100) / 100) : 0,
      },
    ];
  }),
);

// Patricia's own Skill_Level 1-21 maps to its internal 500-3000 ladder. The UI
// exposes 500-2400, so levels 1-16 are enough; 21 is full strength.
const PATRICIA_SKILL_BY_ELO: Record<number, number> = {
  500: 1, 600: 1, 700: 1, 800: 2, 900: 2,
  1000: 3, 1100: 3, 1200: 4, 1300: 5, 1400: 6,
  1500: 7, 1600: 8, 1700: 9, 1800: 10, 1900: 11,
  2000: 12, 2100: 13, 2200: 14, 2300: 15, 2400: 16,
};

export const PATRICIA_STRENGTH_MAP: Record<string, EngineConfig> = Object.fromEntries(
  STOCKFISH_ELO_LEVELS.map((elo) => {
    const normalized = (elo - 500) / (2400 - 500);
    const patriciaSkill = PATRICIA_SKILL_BY_ELO[elo] ?? 16;
    const shallow = elo <= 1000;
    return [
      `elo-${elo}`,
      {
        skill: patriciaSkill,
        patriciaSkill,
        elo,
        movetime: Math.round(220 + normalized * 900),
        searchDepth: shallow ? Math.max(1, Math.round((elo - 500) / 200) + 1) : undefined,
        candidateMoveCount: 1,
        maxCandidateLossCp: 0,
        randomMoveChance: 0,
      },
    ];
  }),
);

export const ENGINE_STRENGTH_MAPS: Record<EngineId, Record<string, EngineConfig>> = {
  stockfish: STRENGTH_MAP,
  patricia: PATRICIA_STRENGTH_MAP,
};

export function engineConfig(engine: EngineId, level: string): EngineConfig {
  return ENGINE_STRENGTH_MAPS[engine][level] ?? ENGINE_STRENGTH_MAPS[engine]['elo-800'];
}

// ===================== Game Mode =====================
export type GameMode = 'hvh' | 'hwe' | 'hbe' | 'online';
