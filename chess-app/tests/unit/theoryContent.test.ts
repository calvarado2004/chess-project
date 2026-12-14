import { describe, it, expect } from 'vitest';
import { lessons, categories, getLessonsByCategory } from '../../src/data';
import {
  applyLessonMove,
  parseFEN,
  resolveExpectedMove,
  resolveExpectedMoves,
  movesEqual,
  isSquare,
} from '../../src/lib/theoryBoard';

const AID_COLORS = new Set(['blue', 'green', 'red', 'yellow']);

describe('course catalogue integrity', () => {
  it('has unique ids and defined categories', () => {
    const ids = lessons.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    const categoryIds = new Set(categories.map((c) => c.id));
    for (const lesson of lessons) {
      expect(categoryIds.has(lesson.category)).toBe(true);
    }
  });

  it('ships the expanded catalogue', () => {
    expect(getLessonsByCategory('openings').length).toBeGreaterThanOrEqual(20);
    expect(getLessonsByCategory('middlegame').length).toBeGreaterThanOrEqual(21);
    expect(getLessonsByCategory('endings').length).toBeGreaterThanOrEqual(19);
    expect(getLessonsByCategory('fundamentals').length).toBeGreaterThanOrEqual(7);
    expect(lessons.length).toBeGreaterThanOrEqual(68);
  });

  it('includes the new courses', () => {
    for (const id of [
      'queens-indian',
      'grunfeld-defense',
      'pirc-defense',
      'alekhine-defense',
      'petroff-defense',
      'minor-piece-coordination',
      'candidate-moves',
      'minority-attack',
      'hanging-pawns',
      'isolated-queen-pawn',
      'defensive-technique',
      'basic-mates',
      'opposite-colored-bishops',
      'same-colored-bishops',
      'queen-vs-pawn',
      'chess-notation',
      'thinking-process',
    ]) {
      expect(lessons.some((l) => l.id === id), id).toBe(true);
    }
  });

  it('has non-empty sections and positions for every lesson', () => {
    for (const lesson of lessons) {
      expect(lesson.sections.length, lesson.id).toBeGreaterThan(0);
      for (const section of lesson.sections) {
        expect(section.positions.length, `${lesson.id}: ${section.title}`).toBeGreaterThan(0);
      }
    }
  });

  it('every position has a valid FEN and a legal expected move', () => {
    for (const lesson of lessons) {
      for (const [si, section] of lesson.sections.entries()) {
        for (const [pi, position] of section.positions.entries()) {
          const ctx = `${lesson.id} s${si}p${pi}`;
          let state;
          expect(() => {
            state = parseFEN(position.fen);
          }, `${ctx}: ${position.fen}`).not.toThrow();
          if (!position.expectedMove) continue;
          const move = resolveExpectedMove(state!, position.expectedMove, state!.turn);
          expect(move, `${ctx}: ${position.expectedMove}`).not.toBeNull();
          expect(() => applyLessonMove(state!, move!)).not.toThrow();
        }
      }
    }
  });

  it('every annotation points at a real square with a known color', () => {
    for (const lesson of lessons) {
      const annotated = [
        ...lesson.sections.flatMap((s) => s.positions),
        ...(lesson.exercises || []),
      ].filter((p) => p.arrows || p.highlights);
      for (const position of annotated) {
        for (const arrow of position.arrows || []) {
          expect(isSquare(arrow.from), `${lesson.id}: ${arrow.from}`).toBe(true);
          expect(isSquare(arrow.to), `${lesson.id}: ${arrow.to}`).toBe(true);
          if (arrow.color) expect(AID_COLORS.has(arrow.color), arrow.color).toBe(true);
        }
        for (const highlight of position.highlights || []) {
          expect(isSquare(highlight.square), `${lesson.id}: ${highlight.square}`).toBe(true);
          if (highlight.color) expect(AID_COLORS.has(highlight.color), highlight.color).toBe(true);
        }
      }
    }
  });

  it('every exercise begins with the target side to move', () => {
    for (const lesson of lessons) {
      for (const [ei, exercise] of (lesson.exercises || []).entries()) {
        const ctx = `${lesson.id} ex${ei}`;
        const state = parseFEN(exercise.fen);
        expect(state.turn, ctx).toBe(exercise.targetColor);
      }
    }
  });

  it('every exercise answer is legal and its line can be played', () => {
    for (const lesson of lessons) {
      for (const [ei, exercise] of (lesson.exercises || []).entries()) {
        const ctx = `${lesson.id} ex${ei}`;
        const max = exercise.maxMoves || exercise.expectedMoves.length;
        expect(exercise.expectedMoves.length, ctx).toBeGreaterThan(0);
        if (max === 1) {
          const state = parseFEN(exercise.fen);
          const solutions = resolveExpectedMoves(state, exercise.expectedMoves, exercise.targetColor);
          expect(solutions.length, ctx).toBeGreaterThan(0);
          continue;
        }
        expect(exercise.expectedMoves.length, ctx).toBe(max);
        let state = parseFEN(exercise.fen);
        for (let i = 0; i < exercise.expectedMoves.length; i++) {
          const move = resolveExpectedMove(state, exercise.expectedMoves[i], exercise.targetColor);
          expect(move, `${ctx} move ${i}`).not.toBeNull();
          state = applyLessonMove(state, move!);
          if (i < exercise.expectedMoves.length - 1) {
            const replySan = exercise.replyMoves?.[i];
            expect(replySan, `${ctx} reply ${i}`).toBeTruthy();
            const reply = resolveExpectedMove(state, replySan, state.turn);
            expect(reply, `${ctx} reply ${i}: ${replySan}`).not.toBeNull();
            state = applyLessonMove(state, reply!);
          }
        }
      }
    }
  });

  it('new lessons use board aids', () => {
    for (const id of [
      'queens-indian',
      'grunfeld-defense',
      'pirc-defense',
      'alekhine-defense',
      'petroff-defense',
      'minor-piece-coordination',
      'candidate-moves',
      'minority-attack',
      'hanging-pawns',
      'isolated-queen-pawn',
      'defensive-technique',
      'basic-mates',
      'opposite-colored-bishops',
      'same-colored-bishops',
      'queen-vs-pawn',
      'chess-notation',
      'thinking-process',
    ]) {
      const lesson = lessons.find((l) => l.id === id)!;
      const positions = lesson.sections.flatMap((s) => s.positions);
      const hasAid = positions.some((p) => p.arrows?.length || p.highlights?.length) ||
        (lesson.exercises || []).some((e) => e.arrows?.length || e.highlights?.length);
      expect(hasAid, id).toBe(true);
    }
  });

  it('has no duplicate IDs inside an exercise solution list', () => {
    for (const lesson of lessons) {
      for (const exercise of lesson.exercises || []) {
        const normalized = exercise.expectedMoves.map((m) => m.replace(/[+#!?]/g, ''));
        expect(new Set(normalized).size).toBe(normalized.length);
      }
    }
  });

  it('keeps a legal answer for every alternative exercise', () => {
    for (const lesson of lessons) {
      for (const exercise of lesson.exercises || []) {
        if ((exercise.maxMoves || exercise.expectedMoves.length) !== 1) continue;
        const state = parseFEN(exercise.fen);
        const moves = resolveExpectedMoves(state, exercise.expectedMoves, exercise.targetColor);
        expect(moves.length, `${lesson.id}: ${exercise.title}`).toBeGreaterThan(0);
        expect(moves.every((m) => movesEqual(m, m))).toBe(true);
      }
    }
  });
});
