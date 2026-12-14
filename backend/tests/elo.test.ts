import assert from 'node:assert/strict';
import test from 'node:test';
import {
  expectedScore,
  getKFactor,
  calculatePerformanceRating,
  calculateRatingChange,
  calculateAveragePerformance,
  calculateELOStats,
} from '../src/engine/elo.js';

// ---------- expectedScore ----------

test('expectedScore returns 0.5 when both players have equal rating', () => {
  assert.equal(expectedScore(1500, 1500), 0.5);
});

test('expectedScore favors higher-rated player', () => {
  const higher = expectedScore(2000, 1500);
  const lower = expectedScore(1500, 2000);
  assert.ok(higher > 0.5, 'higher-rated player should have > 0.5 expected score');
  assert.ok(lower < 0.5, 'lower-rated player should have < 0.5 expected score');
  assert.equal(higher + lower, 1, 'expected scores should sum to 1');
});

test('expectedScore returns ~1.0 for massive rating advantage', () => {
  assert.ok(expectedScore(3000, 800) > 0.99, 'should be nearly 1.0 for 2200-point advantage');
});

test('expectedScore returns ~0.0 for massive rating disadvantage', () => {
  assert.ok(expectedScore(800, 3000) < 0.01, 'should be nearly 0.0 for 2200-point disadvantage');
});

test('expectedScore handles 400-point difference correctly', () => {
  // E = 1 / (1 + 10^1) = 1 / 11 ≈ 0.0909
  assert.ok(Math.abs(expectedScore(1000, 1400) - 0.0909) < 0.001);
});

// ---------- getKFactor ----------

test('getKFactor returns 32 for new players (< 30 games)', () => {
  assert.equal(getKFactor(1200, 0), 32);
  assert.equal(getKFactor(1500, 10), 32);
  assert.equal(getKFactor(1800, 29), 32);
});

test('getKFactor returns 24 for established players (30+ games, < 2000 rating)', () => {
  assert.equal(getKFactor(1200, 30), 24);
  assert.equal(getKFactor(1500, 50), 24);
  assert.equal(getKFactor(1999, 100), 24);
});

test('getKFactor returns 16 for high-rated players (2000+, 30+ games)', () => {
  assert.equal(getKFactor(2000, 30), 16);
  assert.equal(getKFactor(2200, 50), 16);
  assert.equal(getKFactor(2500, 100), 16);
});

test('getKFactor prioritizes game count over rating', () => {
  assert.equal(getKFactor(2100, 20), 32, 'new player with high rating still gets higher K');
});

// ---------- calculatePerformanceRating ----------

test('calculatePerformanceRating returns opponent + 400 for a win', () => {
  assert.equal(calculatePerformanceRating(1500, 'win'), 1900);
});

test('calculatePerformanceRating returns opponent - 400 for a loss', () => {
  assert.equal(calculatePerformanceRating(1500, 'loss'), 1100);
});

test('calculatePerformanceRating returns opponent rating for a draw', () => {
  assert.equal(calculatePerformanceRating(1500, 'draw'), 1500);
});

test('calculatePerformanceRating handles extreme ratings', () => {
  assert.equal(calculatePerformanceRating(3000, 'win'), 3400);
  assert.equal(calculatePerformanceRating(800, 'loss'), 400);
});

// ---------- calculateRatingChange ----------

test('calculateRatingChange computes correct change for equal-rated players - win', () => {
  const result = calculateRatingChange(1500, 1500, 'win', 50);
  // E = 0.5, S = 1, K = 24 => ΔR = 24 * (1 - 0.5) = 12
  assert.equal(result.eloChange, 12);
  assert.equal(result.newRating, 1512);
});

test('calculateRatingChange computes correct change for equal-rated players - loss', () => {
  const result = calculateRatingChange(1500, 1500, 'loss', 50);
  // E = 0.5, S = 0, K = 24 => ΔR = 24 * (0 - 0.5) = -12
  assert.equal(result.eloChange, -12);
  assert.equal(result.newRating, 1488);
});

test('calculateRatingChange computes correct change for equal-rated players - draw', () => {
  const result = calculateRatingChange(1500, 1500, 'draw', 50);
  // E = 0.5, S = 0.5, K = 24 => ΔR = 24 * (0.5 - 0.5) = 0
  assert.equal(result.eloChange, 0);
  assert.equal(result.newRating, 1500);
});

test('calculateRatingChange uses higher K-factor for new players', () => {
  const newPlayer = calculateRatingChange(1500, 1500, 'win', 10);
  const established = calculateRatingChange(1500, 1500, 'win', 50);
  assert.equal(newPlayer.eloChange, 16, 'K=32 for new player');
  assert.equal(established.eloChange, 12, 'K=24 for established player');
});

test('calculateRatingChange caps rating at minimum (800)', () => {
  const result = calculateRatingChange(800, 2500, 'loss', 50);
  assert.ok(result.newRating >= 800, 'rating should not go below 800');
});

test('calculateRatingChange caps rating at maximum (3000)', () => {
  const result = calculateRatingChange(3000, 800, 'win', 50);
  assert.ok(result.newRating <= 3000, 'rating should not exceed 3000');
});

test('calculateRatingChange caps eloChange between -50 and 50', () => {
  const result = calculateRatingChange(800, 2900, 'loss', 10);
  assert.ok(result.eloChange >= -50, 'change should not be less than -50');
  assert.ok(result.eloChange <= 50, 'change should not be more than 50');
});

test('calculateRatingChange calculates performance rating for wins and losses', () => {
  const win = calculateRatingChange(1500, 1800, 'win', 50);
  assert.equal(win.performanceRating, 2200, '1800 + 400');

  const loss = calculateRatingChange(1500, 1800, 'loss', 50);
  assert.equal(loss.performanceRating, 1400, '1800 - 400');
});

test('calculateRatingChange calculates average performance for draws', () => {
  const result = calculateRatingChange(1500, 1800, 'draw', 50);
  assert.equal(result.performanceRating, 1650, '(1500 + 1800) / 2');
});

test('calculateRatingChange handles higher-rated player beating lower-rated player', () => {
  const result = calculateRatingChange(2000, 1500, 'win', 50);
  assert.ok(result.eloChange > 0, 'should gain rating for expected win');
  assert.ok(result.eloChange < 10, 'should gain little for expected win');
});

test('calculateRatingChange handles lower-rated player beating higher-rated player', () => {
  const result = calculateRatingChange(1500, 2000, 'win', 50);
  assert.ok(result.eloChange > 15, 'should gain significant rating for upset');
});

// ---------- calculateAveragePerformance ----------

test('calculateAveragePerformance returns null for empty games array', () => {
  assert.equal(calculateAveragePerformance([]), null);
});

test('calculateAveragePerformance calculates performance for all wins', () => {
  const games = [
    { result: 'win' as const, opponentRating: 1500 },
    { result: 'win' as const, opponentRating: 1600 },
  ];
  // averageOpponent = 1550, score = 2 = games.length => 1550 + 400 = 1950
  assert.equal(calculateAveragePerformance(games), 1950);
});

test('calculateAveragePerformance calculates performance for all losses', () => {
  const games = [
    { result: 'loss' as const, opponentRating: 1500 },
    { result: 'loss' as const, opponentRating: 1600 },
  ];
  // averageOpponent = 1550, score = 0 => 1550 - 400 = 1150
  assert.equal(calculateAveragePerformance(games), 1150);
});

test('calculateAveragePerformance calculates performance for mixed results', () => {
  const games = [
    { result: 'win' as const, opponentRating: 1500 },
    { result: 'loss' as const, opponentRating: 1500 },
  ];
  // averageOpponent = 1500, score = 1, games = 2
  // 1500 + 400 * log10(1 / (2 - 1)) = 1500 + 400 * log10(1) = 1500
  assert.equal(calculateAveragePerformance(games), 1500);
});

test('calculateAveragePerformance handles single game', () => {
  const games = [{ result: 'win' as const, opponentRating: 1600 }];
  assert.equal(calculateAveragePerformance(games), 2000, '1600 + 400');
});

test('calculateAveragePerformance handles draws in mixed results', () => {
  const games = [
    { result: 'win' as const, opponentRating: 1500 },
    { result: 'draw' as const, opponentRating: 1500 },
    { result: 'loss' as const, opponentRating: 1500 },
  ];
  // averageOpponent = 1500, score = 1.5, games = 3
  // 1500 + 400 * log10(1.5 / (3 - 1.5)) = 1500 + 400 * log10(1) = 1500
  assert.equal(calculateAveragePerformance(games), 1500);
});

// ---------- calculateELOStats ----------

test('calculateELOStats calculates correct win rate', () => {
  const stats = calculateELOStats(1500, 10, 6, 3, 1, []);
  assert.equal(stats.winRate, 60);
  assert.equal(stats.games, 10);
  assert.equal(stats.wins, 6);
  assert.equal(stats.losses, 3);
  assert.equal(stats.draws, 1);
});

test('calculateELOStats returns 0 win rate for no games', () => {
  const stats = calculateELOStats(1200, 0, 0, 0, 0, []);
  assert.equal(stats.winRate, 0);
});

test('calculateELOStats includes recent games capped at 10', () => {
  const history = Array.from({ length: 15 }, (_, i) => ({
    result: i % 3 === 0 ? 'win' as const : i % 3 === 1 ? 'loss' as const : 'draw' as const,
    opponentRating: 1400 + i * 10,
    opponent: `Player${i}`,
    eloChange: i % 3 === 0 ? 10 : i % 3 === 1 ? -10 : 0,
    created_at: new Date(Date.now() - i * 86400000).toISOString(),
  }));
  const stats = calculateELOStats(1500, 15, 5, 5, 5, history);
  assert.equal(stats.recentGames.length, 10, 'recent games should be capped at 10');
});

test('calculateELOStats defaults opponent to Stockfish when not provided', () => {
  const history = [{
    result: 'win' as const,
    opponentRating: 1500,
    eloChange: 10,
  }];
  const stats = calculateELOStats(1500, 1, 1, 0, 0, history);
  assert.equal(stats.recentGames[0].opponent, 'Stockfish');
});

test('calculateELOStats calculates performance rating from game history', () => {
  const history = [
    { result: 'win' as const, opponentRating: 1600, eloChange: 12 },
    { result: 'win' as const, opponentRating: 1700, eloChange: 15 },
  ];
  const stats = calculateELOStats(1500, 2, 2, 0, 0, history);
  assert.ok(stats.performanceRating !== null);
  assert.ok(stats.performanceRating! > 1500);
});

test('calculateELOStats handles empty game history', () => {
  const stats = calculateELOStats(1200, 0, 0, 0, 0, []);
  assert.equal(stats.performanceRating, null);
  assert.equal(stats.recentGames.length, 0);
});
