import { describe, it, expect } from 'vitest';
import {
  EMPTY,
  W_KING,
  B_KING,
  W_QUEEN,
  W_ROOK,
  B_PAWN,
  B_ROOK,
} from '../../src/engine';
import {
  applyLessonMove,
  arrowsForMove,
  coordToSquare,
  decodePackedPosition,
  encodePackedPosition,
  expectedMoveSan,
  isSquare,
  lessonExerciseCount,
  lessonPositionCount,
  lessonProgressPercent,
  moveToSAN,
  movesEqual,
  parseFEN,
  pieceAt,
  resolveExpectedMove,
  resolveExpectedMoves,
  resumePosition,
  squareToCoord,
} from '../../src/lib/theoryBoard';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const CASTLE_READY = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';

describe('FEN parsing', () => {
  it('parses the starting position', () => {
    const state = parseFEN(START);
    expect(state.turn).toBe('w');
    expect(state.board[0][4]).toBe(B_KING);
    expect(state.board[7][4]).toBe(W_KING);
    expect(state.board[6][4]).toBe(1);
    expect(state.castlingRights).toEqual({ wK: true, wQ: true, bK: true, bQ: true });
    expect(state.enPassantTarget).toBeNull();
    expect(state.halfmoveClock).toBe(0);
    expect(state.fullmoveNumber).toBe(1);
    expect(state.gameStatus).toBe('normal');
    expect(state.gameOver).toBe(false);
  });

  it('parses castling rights, en passant and clocks', () => {
    const state = parseFEN('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 4 3');
    expect(state.enPassantTarget).toEqual({ row: 2, col: 3 });
    expect(state.halfmoveClock).toBe(4);
    expect(state.fullmoveNumber).toBe(3);
  });

  it('parses a position with a check', () => {
    const state = parseFEN('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP1PP/RNBQKBNR w KQkq - 1 3');
    expect(state.gameStatus).toBe('check');
    expect(state.gameOver).toBe(false);
  });

  it('marks checkmate as game over', () => {
    const mate = parseFEN('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(mate.gameStatus).toBe('checkmate');
    expect(mate.gameOver).toBe(true);
  });

  it('rejects malformed FENs', () => {
    expect(() => parseFEN('8/8/8/8/8/8/8 w - - 0 1')).toThrow();
    expect(() => parseFEN('8/8/8/8/8/8/8/9 w - - 0 1')).toThrow();
    expect(() => parseFEN('8/8/8/8/8/8/8 w - - 0 1')).toThrow();
    expect(() => parseFEN('8/8/8/8/8/8/8/4x3 w - - 0 1')).toThrow();
    expect(() => parseFEN('')).toThrow();
  });
});

describe('square helpers', () => {
  it('round-trips coordinates', () => {
    for (const square of ['a1', 'h1', 'a8', 'h8', 'e4', 'd5']) {
      expect(coordToSquare(squareToCoord(square))).toBe(square);
    }
    expect(squareToCoord('e4')).toEqual({ row: 4, col: 4 });
    expect(() => squareToCoord('z9')).toThrow();
    expect(isSquare('e4')).toBe(true);
    expect(isSquare('e9')).toBe(false);
    expect(isSquare(42)).toBe(false);
  });

  it('reads pieces from a parsed position', () => {
    const state = parseFEN(START);
    expect(pieceAt(state, 'e1')).toBe(W_KING);
    expect(pieceAt(state, 'e8')).toBe(B_KING);
    expect(pieceAt(state, 'e4')).toBe(EMPTY);
  });
});

describe('SAN generation', () => {
  it('writes pawn and piece moves', () => {
    const state = parseFEN(START);
    expect(moveToSAN(state, { from: { row: 6, col: 4 }, to: { row: 4, col: 4 } })).toBe('e4');
    expect(moveToSAN(state, { from: { row: 7, col: 6 }, to: { row: 5, col: 5 } })).toBe('Nf3');
  });

  it('writes castling, captures, promotion and mate markers', () => {
    const castle = parseFEN(CASTLE_READY);
    expect(moveToSAN(castle, {
      from: { row: 7, col: 4 }, to: { row: 7, col: 6 }, castle: 'K',
    })).toBe('O-O');
    expect(moveToSAN(castle, {
      from: { row: 7, col: 4 }, to: { row: 7, col: 2 }, castle: 'Q',
    })).toBe('O-O-O');

    const promo = parseFEN('8/P7/8/8/8/8/8/4K2k w - - 0 1');
    expect(moveToSAN(promo, {
      from: { row: 1, col: 0 }, to: { row: 0, col: 0 }, promotion: 'q',
    })).toBe('a8=Q+');

    const mate = parseFEN('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2');
    // Black queen d8-h4 is Fool's mate.
    const queenMate = resolveExpectedMove(mate, 'Qh4#', 'b');
    expect(queenMate).not.toBeNull();
    expect(moveToSAN(mate, queenMate!)).toBe('Qh4#');
  });

  it('disambiguates two identical pieces', () => {
    const state = parseFEN('8/8/8/8/8/8/8/R1R1K3 w - - 0 1');
    const move = resolveExpectedMove(state, 'Rc1b1', 'w');
    expect(move).not.toBeNull();
    expect(moveToSAN(state, move!)).toBe('Rcb1');
    const other = resolveExpectedMove(state, 'Rab1', 'w');
    expect(other).not.toBeNull();
    expect(moveToSAN(state, other!)).toBe('Rab1');
  });

  it('uses rank disambiguation when two rooks share a file', () => {
    const state = parseFEN('8/8/8/8/8/R7/8/R3K3 w - - 0 1');
    const upper = resolveExpectedMove(state, 'R3a2', 'w');
    expect(upper).not.toBeNull();
    expect(moveToSAN(state, upper!)).toBe('R3a2');
    const lower = resolveExpectedMove(state, 'R1a2', 'w');
    expect(lower).not.toBeNull();
    expect(moveToSAN(state, lower!)).toBe('R1a2');
  });

  it('writes en passant and promotion without a capture as SAN', () => {
    const ep = parseFEN('rnbqkbnr/1pp1pppp/p7/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3');
    expect(moveToSAN(ep, resolveExpectedMove(ep, 'exd6')!)).toBe('exd6');

    const promo = parseFEN('8/P7/8/8/8/8/8/4K2k w - - 0 1');
    const move = resolveExpectedMove(promo, 'a8Q')!;
    expect(move.promotion).toBe('q');
    expect(moveToSAN(promo, move)).toBe('a8=Q+');
  });
});

describe('expected move resolution', () => {
  it('resolves UCI and SAN for White and Black', () => {
    const state = parseFEN(START);
    expect(resolveExpectedMove(state, 'e2e4')?.to).toEqual({ row: 4, col: 4 });
    expect(resolveExpectedMove(state, 'e4')?.to).toEqual({ row: 4, col: 4 });
    expect(resolveExpectedMove(state, 'Nf3')?.to).toEqual({ row: 5, col: 5 });
    expect(resolveExpectedMove(state, 'e7e5', 'b')?.to).toEqual({ row: 3, col: 4 });
  });

  it('resolves castling, captures, checks and promotion', () => {
    const castle = parseFEN(CASTLE_READY);
    expect(resolveExpectedMove(castle, 'O-O')?.castle).toBe('K');
    expect(resolveExpectedMove(castle, '0-0-0')?.castle).toBe('Q');

    const capture = parseFEN('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3');
    expect(resolveExpectedMove(capture, 'exd5')?.to).toEqual({ row: 3, col: 3 });

    const promo = parseFEN('8/P7/8/8/8/8/8/4K2k w - - 0 1');
    expect(resolveExpectedMove(promo, 'a8=Q')?.promotion).toBe('q');
    expect(resolveExpectedMove(promo, 'a7a8q')?.promotion).toBe('q');
  });

  it('returns null for illegal, ambiguous or empty moves', () => {
    const state = parseFEN(START);
    expect(resolveExpectedMove(state, undefined)).toBeNull();
    expect(resolveExpectedMove(state, null)).toBeNull();
    expect(resolveExpectedMove(state, '')).toBeNull();
    expect(resolveExpectedMove(state, 'Qh5')).toBeNull();
    expect(resolveExpectedMove(state, 'not-a-move')).toBeNull();
    expect(resolveExpectedMove(state, 'e2e5')).toBeNull();
    expect(resolveExpectedMove(state, 'Ra1a8')).toBeNull();
    const knights = parseFEN('8/8/8/8/8/8/8/1N2KN2 w - - 0 1');
    expect(resolveExpectedMove(knights, 'Nd2', 'w')).toBeNull();
    const mate = parseFEN('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(resolveExpectedMove(mate, 'e4', 'w')).toBeNull();
  });

  it('prefers a queen when a UCI promotion omits the piece', () => {
    const promo = parseFEN('8/P7/8/8/8/8/8/4K2k w - - 0 1');
    const move = resolveExpectedMove(promo, 'a7a8');
    expect(move?.promotion).toBe('q');
  });

  it('rejects unknown SAN disambiguation and fileless pawn captures', () => {
    const rooks = parseFEN('8/8/8/8/8/R7/8/R3K3 w - - 0 1');
    expect(resolveExpectedMove(rooks, 'Rxa2')).toBeNull();
    const pawns = parseFEN('8/8/8/8/2P1P3/8/8/4K2k w - - 0 1');
    expect(resolveExpectedMove(pawns, 'xd5')).toBeNull();
  });

  it('resolves alternative solutions and dedupes', () => {
    const state = parseFEN('8/8/8/8/8/8/8/4K2R w - - 0 1');
    const moves = resolveExpectedMoves(state, ['Rf1', 'Rg1', 'Rf1', 'nonsense']);
    expect(moves).toHaveLength(2);
  });

  it('reports the SAN form of an expected move', () => {
    const state = parseFEN('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2');
    expect(expectedMoveSan(state, 'd8h4')).toBe('Qh4#');
    expect(expectedMoveSan(state, 'bad')).toBeNull();
  });
});

describe('applying lesson moves', () => {
  it('applies a pawn move and updates clocks and en passant', () => {
    const state = parseFEN(START);
    const move = resolveExpectedMove(state, 'e2e4')!;
    const after = applyLessonMove(state, move);
    expect(after.turn).toBe('b');
    expect(after.board[4][4]).toBe(1);
    expect(after.board[6][4]).toBe(EMPTY);
    expect(after.enPassantTarget).toEqual({ row: 5, col: 4 });
    expect(after.halfmoveClock).toBe(0);
    expect(after.fullmoveNumber).toBe(1);
    expect(after.moveHistory).toEqual(['e4']);
    expect(after.lastMove).toEqual(move);

    const reply = resolveExpectedMove(after, 'e7e5', 'b')!;
    const afterReply = applyLessonMove(after, reply);
    expect(afterReply.turn).toBe('w');
    expect(afterReply.fullmoveNumber).toBe(2);
  });

  it('moves the rook when castling and clears the rights', () => {
    const state = parseFEN(CASTLE_READY);
    const after = applyLessonMove(state, resolveExpectedMove(state, 'O-O')!);
    expect(after.board[7][6]).toBe(W_KING);
    expect(after.board[7][5]).toBe(W_ROOK);
    expect(after.board[7][7]).toBe(EMPTY);
    expect(after.castlingRights).toEqual({ wK: false, wQ: false, bK: true, bQ: true });
    expect(after.moveHistory).toEqual(['O-O']);
  });

  it('handles en passant captures', () => {
    const state = parseFEN('rnbqkbnr/1pp1pppp/p7/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3');
    const move = resolveExpectedMove(state, 'exd6')!;
    expect(move.enPassant).toBe(true);
    const after = applyLessonMove(state, move);
    expect(after.board[2][3]).toBe(1);
    expect(after.board[3][3]).toBe(EMPTY);
    expect(after.capturedByWhite).toEqual([B_PAWN]);
  });

  it('handles promotion and captures', () => {
    const state = parseFEN('8/P7/8/8/8/8/8/4K2k w - - 0 1');
    const after = applyLessonMove(state, resolveExpectedMove(state, 'a8=Q')!);
    expect(after.board[0][0]).toBe(W_QUEEN);
    expect(after.moveHistory).toEqual(['a8=Q+']);
  });

  it('records captures by both sides', () => {
    const state = parseFEN('r3k3/8/8/8/8/8/8/R3K3 w - - 0 1');
    const whiteTakes = applyLessonMove(state, resolveExpectedMove(state, 'Rxa8+')!);
    expect(whiteTakes.capturedByWhite).toEqual([B_ROOK]);
    expect(whiteTakes.moveHistory).toEqual(['Rxa8+']);
  });

  it('updates halfmove clocks and castling rights after quiet and rook moves', () => {
    const quiet = applyLessonMove(parseFEN(START), resolveExpectedMove(parseFEN(START), 'Nf3')!);
    expect(quiet.halfmoveClock).toBe(1);

    const castle = parseFEN(CASTLE_READY);
    const afterRook = applyLessonMove(castle, resolveExpectedMove(castle, 'Ra2', 'w')!);
    expect(afterRook.castlingRights).toEqual({ wK: true, wQ: false, bK: true, bQ: true });

    const blackRook = applyLessonMove(
      parseFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'),
      resolveExpectedMove(parseFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), 'Rxa8+')!,
    );
    expect(blackRook.castlingRights.bQ).toBe(false);
    expect(blackRook.gameStatus).toBe('check');
  });

  it('sets checkmate status after a mating move', () => {
    const state = parseFEN('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2');
    const after = applyLessonMove(state, resolveExpectedMove(state, 'Qh4#', 'b')!);
    expect(after.gameStatus).toBe('checkmate');
    expect(after.gameOver).toBe(true);
  });

  it('returns a cloned state for an empty origin', () => {
    const state = parseFEN(START);
    const after = applyLessonMove(state, { from: { row: 4, col: 4 }, to: { row: 3, col: 4 } });
    expect(after).not.toBe(state);
    expect(after.board).not.toBe(state.board);
    expect(after.moveHistory).toEqual([]);
  });
});

describe('move comparison and arrows', () => {
  it('compares from, to and promotion', () => {
    const a = { from: { row: 1, col: 1 }, to: { row: 3, col: 1 } };
    const b = { from: { row: 1, col: 1 }, to: { row: 3, col: 1 } };
    const c = { from: { row: 1, col: 1 }, to: { row: 3, col: 1 }, promotion: 'q' };
    expect(movesEqual(a, b)).toBe(true);
    expect(movesEqual(a, c)).toBe(false);
  });

  it('builds an arrow from a move', () => {
    expect(arrowsForMove({ from: { row: 6, col: 4 }, to: { row: 4, col: 4 } }))
      .toEqual({ from: 'e2', to: 'e4', color: 'green' });
    expect(arrowsForMove({ from: { row: 0, col: 0 }, to: { row: 0, col: 7 } }, 'red', 'danger'))
      .toEqual({ from: 'a8', to: 'h8', color: 'red', label: 'danger' });
  });
});

describe('progress helpers', () => {
  const lesson = {
    sections: [
      { positions: [0, 0, 0] },
      { positions: [0, 0] },
    ],
    exercises: [{}, {}],
  };

  it('packs and unpacks section/position indexes', () => {
    expect(encodePackedPosition(2, 3)).toBe(23);
    expect(decodePackedPosition(23)).toEqual({ section: 2, position: 3 });
    expect(decodePackedPosition(-4)).toEqual({ section: 0, position: 0 });
  });

  it('clamps stale progress to the lesson', () => {
    expect(resumePosition(lesson, 0)).toEqual({ section: 0, position: 0 });
    expect(resumePosition(lesson, 23)).toEqual({ section: 1, position: 1 });
    expect(resumePosition(lesson, 4)).toEqual({ section: 1, position: 1 });
    expect(resumePosition({ sections: [] }, 23)).toEqual({ section: 0, position: 0 });
  });

  it('resumes positions beyond the tenth in a long section', () => {
    const long = { sections: [{ positions: Array.from({ length: 18 }, () => 0) }, { positions: [0] }] };
    expect(resumePosition(long, 0)).toEqual({ section: 0, position: 0 });
    expect(resumePosition(long, 12)).toEqual({ section: 0, position: 12 });
    expect(resumePosition(long, 18)).toEqual({ section: 1, position: 0 });
    expect(resumePosition(long, 99)).toEqual({ section: 1, position: 0 });
  });

  it('counts positions and exercises', () => {
    expect(lessonPositionCount(lesson)).toBe(5);
    expect(lessonExerciseCount(lesson)).toBe(2);
  });

  it('computes progress percentages', () => {
    expect(lessonProgressPercent(lesson, undefined)).toBe(0);
    expect(lessonProgressPercent(lesson, { lastPositionIndex: 0 })).toBe(20);
    expect(lessonProgressPercent(lesson, { lastPositionIndex: 2 })).toBe(60);
    expect(lessonProgressPercent(lesson, { lastPositionIndex: 4 })).toBe(100);
    expect(lessonProgressPercent({ sections: [] }, { lastPositionIndex: 0 })).toBe(0);
    expect(lessonProgressPercent(lesson, { completed: true, lastPositionIndex: 0 })).toBe(100);
  });
});
