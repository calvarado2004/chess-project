import { describe, it, expect } from 'vitest';
import {
  ENGINE_NAMES,
  ENGINE_STRENGTH_MAPS,
  ENGINE_URLS,
  PATRICIA_STRENGTH_MAP,
  STOCKFISH_ELO_LEVELS,
  STRENGTH_MAP,
  engineConfig,
} from '../../src/engine';

describe('engine catalogue', () => {
  it('exposes both playable engines and their worker URLs', () => {
    expect(Object.keys(ENGINE_NAMES).sort()).toEqual(['patricia', 'stockfish']);
    expect(ENGINE_URLS.stockfish).toMatch(/stockfish-19-lite-single\.js$/);
    expect(ENGINE_URLS.patricia).toMatch(/patricia\/5\.1-single-3\/worker\.js$/);
  });

  it('keeps the 500-2400 ladder for both engines', () => {
    for (const elo of STOCKFISH_ELO_LEVELS) {
      const level = `elo-${elo}`;
      expect(STRENGTH_MAP[level].elo).toBe(elo);
      expect(PATRICIA_STRENGTH_MAP[level].elo).toBe(elo);
      expect(ENGINE_STRENGTH_MAPS.stockfish[level]).toBe(STRENGTH_MAP[level]);
      expect(ENGINE_STRENGTH_MAPS.patricia[level]).toBe(PATRICIA_STRENGTH_MAP[level]);
    }
  });

  it('maps Patricia Skill_Level monotonically from 1 to 16', () => {
    const skills = STOCKFISH_ELO_LEVELS.map((elo) => PATRICIA_STRENGTH_MAP[`elo-${elo}`].patriciaSkill);
    expect(skills[0]).toBe(1);
    expect(skills[skills.length - 1]).toBe(16);
    for (let i = 1; i < skills.length; i++) {
      expect(skills[i]).toBeGreaterThanOrEqual(skills[i - 1]!);
    }
    for (const skill of skills) {
      expect(skill).toBeGreaterThanOrEqual(1);
      expect(skill).toBeLessThanOrEqual(21);
    }
  });

  it('keeps Patricia on one PV and Stockfish weakening below 1320', () => {
    expect(PATRICIA_STRENGTH_MAP['elo-800'].candidateMoveCount).toBe(1);
    expect(PATRICIA_STRENGTH_MAP['elo-800'].randomMoveChance).toBe(0);
    expect(STRENGTH_MAP['elo-800'].uciElo).toBeUndefined();
    expect(STRENGTH_MAP['elo-800'].randomMoveChance).toBeGreaterThan(0);
    expect(STRENGTH_MAP['elo-1400'].uciElo).toBe(1400);
  });

  it('falls back to a known level for unknown strengths', () => {
    expect(engineConfig('stockfish', 'nope').elo).toBe(800);
    expect(engineConfig('patricia', 'nope').elo).toBe(800);
  });
});
