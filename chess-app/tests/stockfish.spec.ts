import { expect, test } from '@playwright/test';
import { STOCKFISH_ELO_LEVELS, STRENGTH_MAP } from '../src/engine/types';

test('low Stockfish levels include tapered random legal move chances', () => {
  const lowLevels = STOCKFISH_ELO_LEVELS.filter((elo) => elo <= 1300);
  const nativeLevels = STOCKFISH_ELO_LEVELS.filter((elo) => elo >= 1400);

  expect(lowLevels).toEqual([500, 600, 700, 800, 900, 1000, 1100, 1200, 1300]);
  expect(STRENGTH_MAP['elo-500'].randomMoveChance).toBe(0.45);
  expect(STRENGTH_MAP['elo-900'].randomMoveChance).toBeGreaterThan(STRENGTH_MAP['elo-1300'].randomMoveChance);
  expect(STRENGTH_MAP['elo-1300'].randomMoveChance).toBe(0.08);

  for (const elo of lowLevels) {
    expect(STRENGTH_MAP[`elo-${elo}`].uciElo).toBeUndefined();
    expect(STRENGTH_MAP[`elo-${elo}`].randomMoveChance).toBeGreaterThan(0);
  }

  for (const elo of nativeLevels) {
    expect(STRENGTH_MAP[`elo-${elo}`].randomMoveChance).toBe(0);
  }
});

test('Stockfish 19 worker returns moves while replaying the mate del pastor line', async ({ page }) => {
  await page.goto('/');

  const result = await page.evaluate(async () => {
    return await new Promise<{
      ok: boolean;
      bestmoves: string[];
      errors: string[];
      messages: string[];
    }>((resolve) => {
      const worker = new Worker('/engines/stockfish/stockfish-19-lite-single.js', { type: 'classic' });
      const messages: string[] = [];
      const errors: string[] = [];
      const bestmoves: string[] = [];
      const pastorFens = [
        // 1. e4
        'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
        // 1. e4 e5 2. Bc4
        'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2',
        // 1. e4 e5 2. Bc4 Nc6 3. Qh5
        'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
        // 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#
        'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4',
      ];

      const done = (ok: boolean) => {
        clearTimeout(timeout);
        worker.terminate();
        resolve({ ok, bestmoves, errors, messages });
      };

      const send = (command: string) => {
        messages.push(`> ${command}`);
        worker.postMessage(command);
      };

      const requestMove = (fen: string) => {
        send(`position fen ${fen}`);
        send('go movetime 200');
      };

      const timeout = window.setTimeout(() => done(false), 10_000);

      worker.onerror = (event) => {
        errors.push(event.message);
        done(false);
      };

      worker.onmessage = (event) => {
        const message = String(event.data);
        messages.push(message);

        if (message === 'uciok') {
          send('isready');
          return;
        }

        if (message === 'readyok') {
          send('setoption name UCI_LimitStrength value true');
          send('setoption name UCI_Elo value 1320');
          send('setoption name Skill Level value 0');
          send('ucinewgame');
          requestMove(pastorFens[0]);
          return;
        }

        if (message.startsWith('bestmove')) {
          bestmoves.push(message);
          if (bestmoves.length === pastorFens.length) {
            done(true);
          } else {
            requestMove(pastorFens[bestmoves.length]);
          }
        }
      };

      send('uci');
    });
  });

  expect(result.errors).toEqual([]);
  expect(result.messages).toContain('uciok');
  expect(result.messages).toContain('readyok');
  expect(result.ok).toBe(true);
  expect(result.bestmoves.slice(0, 3)).toHaveLength(3);
  for (const bestmove of result.bestmoves.slice(0, 3)) {
    expect(bestmove).toMatch(/^bestmove [a-h][1-8][a-h][1-8][qrbn]?/);
  }
  expect(result.bestmoves[3]).toBe('bestmove (none)');
});

test('Patricia 5.1 worker speaks UCI under cross-origin isolation', async ({ page }) => {
  await page.goto('/');

  const result = await page.evaluate(async () => {
    return await new Promise<{ isolated: boolean; bestmove: string; errors: string[] }>((resolve) => {
      const worker = new Worker('/engines/patricia/5.1-single-3/worker.js', { type: 'classic' });
      const errors: string[] = [];
      let bestmove = '';
      let ready = false;

      const done = () => {
        clearTimeout(timeout);
        worker.terminate();
        resolve({ isolated: self.crossOriginIsolated, bestmove, errors });
      };

      const timeout = window.setTimeout(done, 15_000);
      worker.onerror = (event) => { errors.push(event.message); done(); };
      worker.onmessage = (event) => {
        const message = String(event.data);
        if (message === 'uciok') {
          worker.postMessage('isready');
          return;
        }
        if (message === 'readyok') {
          ready = true;
          worker.postMessage('setoption name Skill_Level value 5');
          worker.postMessage('ucinewgame');
          worker.postMessage('position startpos');
          worker.postMessage('go depth 4');
          return;
        }
        if (ready && message.startsWith('bestmove')) {
          bestmove = message;
          done();
        }
      };
      worker.postMessage('uci');
    });
  });

  expect(result.isolated).toBe(true);
  expect(result.errors).toEqual([]);
  expect(result.bestmove).toMatch(/^bestmove [a-h][1-8][a-h][1-8][qrbn]?/);
});
