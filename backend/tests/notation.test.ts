import assert from 'node:assert/strict';
import test from 'node:test';
import { generateFEN, parseUCIMove } from '../src/engine/notation.js';
import {
  EMPTY,
  W_PAWN, W_KNIGHT, W_BISHOP, W_ROOK, W_QUEEN, W_KING,
  B_PAWN, B_KNIGHT, B_BISHOP, B_ROOK, B_QUEEN, B_KING,
} from '../src/engine/types.js';
import { createEmptyBoard, initBoard } from '../src/engine/logic.js';

// ---------- generateFEN ----------

test('generateFEN produces standard starting position FEN', () => {
  const board = initBoard();
  const fen = generateFEN(
    board,
    'w',
    { wK: true, wQ: true, bK: true, bQ: true },
    null,
    0,
    1
  );
  assert.equal(fen, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
});

test('generateFEN produces FEN for empty board', () => {
  const board = createEmptyBoard();
  const fen = generateFEN(
    board,
    'w',
    { wK: false, wQ: false, bK: false, bQ: false },
    null,
    0,
    1
  );
  assert.equal(fen, '8/8/8/8/8/8/8/8 w - - 0 1');
});

test('generateFEN includes en passant target square', () => {
  const board = createEmptyBoard();
  board[4][4] = W_PAWN; // e4
  board[3][3] = B_PAWN; // d5
  const fen = generateFEN(
    board,
    'b',
    { wK: false, wQ: false, bK: false, bQ: false },
    { row: 3, col: 4 }, // e5
    0,
    2
  );
  assert.ok(fen.includes(' e5 '), 'should include en passant target');
});

test('generateFEN includes partial castling rights', () => {
  const board = createEmptyBoard();
  board[7][4] = W_KING;
  board[7][7] = W_ROOK;
  const fen = generateFEN(
    board,
    'w',
    { wK: true, wQ: false, bK: false, bQ: false },
    null,
    0,
    1
  );
  assert.ok(fen.includes(' K '), 'should include white kingside castling');
});

test('generateFEN includes halfmove clock and fullmove number', () => {
  const board = createEmptyBoard();
  const fen = generateFEN(
    board,
    'b',
    { wK: false, wQ: false, bK: false, bQ: false },
    null,
    5,
    10
  );
  assert.ok(fen.endsWith(' 5 10'), 'should include halfmove clock and fullmove number');
});

test('generateFEN handles mixed pieces correctly', () => {
  const board = createEmptyBoard();
  board[0] = [B_ROOK, B_KNIGHT, B_BISHOP, B_QUEEN, B_KING, B_BISHOP, B_KNIGHT, B_ROOK];
  board[7][4] = W_KING;
  board[7][6] = W_KNIGHT;
  const fen = generateFEN(
    board,
    'w',
    { wK: false, wQ: false, bK: false, bQ: false },
    null,
    0,
    1
  );
  // King on e1 (col 4), Knight on g1 (col 6) => 4 empty, K, 1 empty, N, 1 empty
  assert.equal(fen, 'rnbqkbnr/8/8/8/8/8/8/4K1N1 w - - 0 1');
});

// ---------- parseUCIMove ----------

test('parseUCIMove parses basic 4-character UCI move', () => {
  const move = parseUCIMove('e2e4');
  assert.ok(move, 'should parse e2e4');
  assert.deepEqual(move!.from, { row: 6, col: 4 });
  assert.deepEqual(move!.to, { row: 4, col: 4 });
});

test('parseUCIMove parses UCI move with queen promotion', () => {
  const move = parseUCIMove('e7e8q');
  assert.ok(move, 'should parse e7e8q');
  assert.deepEqual(move!.from, { row: 1, col: 4 });
  assert.deepEqual(move!.to, { row: 0, col: 4 });
  assert.equal(move!.promotion, 'q');
});

test('parseUCIMove parses UCI move with knight promotion', () => {
  const move = parseUCIMove('e7e8n');
  assert.ok(move, 'should parse e7e8n');
  assert.equal(move!.promotion, 'n');
});

test('parseUCIMove handles uppercase promotion character', () => {
  const move = parseUCIMove('e7e8Q');
  assert.ok(move, 'should parse e7e8Q');
  assert.equal(move!.promotion, 'q', 'should normalize to lowercase');
});

test('parseUCIMove parses moves from all files', () => {
  const move = parseUCIMove('a1h8');
  assert.ok(move, 'should parse a1h8');
  assert.deepEqual(move!.from, { row: 7, col: 0 });
  assert.deepEqual(move!.to, { row: 0, col: 7 });
});

test('parseUCIMove returns null for invalid move string', () => {
  assert.equal(parseUCIMove(''), null);
  assert.equal(parseUCIMove('e2'), null);
  assert.equal(parseUCIMove('e2e'), null);
});

test('parseUCIMove parses knight move', () => {
  const move = parseUCIMove('g1f3');
  assert.ok(move, 'should parse g1f3');
  assert.deepEqual(move!.from, { row: 7, col: 6 });
  assert.deepEqual(move!.to, { row: 5, col: 5 });
});

test('parseUCIMove parses castling as regular move', () => {
  const move = parseUCIMove('e1g1');
  assert.ok(move, 'should parse e1g1');
  assert.deepEqual(move!.from, { row: 7, col: 4 });
  assert.deepEqual(move!.to, { row: 7, col: 6 });
});
