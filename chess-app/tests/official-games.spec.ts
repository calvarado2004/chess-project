import { expect, test } from '@playwright/test';
import { Chess } from 'chess.js';

// Official engine play tests. No random moves: the human side follows a fixed
// opening setup and the engine answers every move. When the engine gives check
// or captures a piece needed for the setup, the helper picks a deterministic
// legal reply (king move, capture, then first legal move) and records it.

const LONDON_WHITE: Array<[string, string]> = [
  ['d2', 'd4'],
  ['g1', 'f3'],
  ['c2', 'c3'],
  ['c1', 'f4'],
  ['e2', 'e3'],
  ['f1', 'd3'],
];

const CARO_KANN_BLACK: Array<[string, string]> = [
  ['c7', 'c6'],
  ['d7', 'd5'],
  ['g8', 'f6'],
  ['e7', 'e6'],
  ['f8', 'e7'],
  ['e8', 'g8'],
];

function chooseHumanMove(game: Chess, from: string, to: string) {
  const legal = game.moves({ verbose: true });
  return (
    legal.find((move) => move.from === from && move.to === to) ||
    legal.find((move) => move.piece === 'k') ||
    legal.find((move) => move.captured) ||
    legal[0]
  );
}

async function playHumanMove(
  page: import('@playwright/test').Page,
  game: Chess,
  from: string,
  to: string,
) {
  const move = chooseHumanMove(game, from, to);
  expect(move, `no legal move from ${from} to ${to}`).toBeTruthy();
  await page.locator(`[data-square="${move!.from}"]`).click();
  await page.locator(`[data-square="${move!.to}"]`).click();
  game.move({ from: move!.from, to: move!.to, promotion: move!.promotion });
}

async function readMove(page: import('@playwright/test').Page, color: 'w' | 'b', index: number) {
  const locator = page.locator(`#moveHistory .move-${color}`).nth(index);
  await expect(locator).not.toHaveText('', { timeout: 20_000 });
  return (await locator.innerText()).trim();
}

for (const engine of ['patricia', 'stockfish'] as const) {
  test(`${engine}: London System, human White 6 moves`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/local');
    await page.selectOption('#engine', engine);
    await page.selectOption('#strength', 'elo-800');
    await expect(page.locator('.stockfish-status')).toContainText('Ready', { timeout: 20_000 });
    await expect(page.locator('.engine-identity')).toContainText(
      engine === 'patricia' ? 'Patricia' : 'Stockfish',
    );

    const game = new Chess();
    for (const [index, [from, to]] of LONDON_WHITE.entries()) {
      await playHumanMove(page, game, from, to);
      const reply = await readMove(page, 'b', index);
      game.move(reply);
    }

    expect(await page.locator('#moveHistory .move-b').count()).toBeGreaterThanOrEqual(6);
  });

  test(`${engine}: Caro-Kann, human Black 6 moves`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/local');
    await page.selectOption('#engine', engine);
    await page.selectOption('#gameMode', 'hbe');
    await page.selectOption('#strength', 'elo-800');
    await expect(page.locator('.stockfish-status')).toContainText('Ready', { timeout: 20_000 });
    await expect(page.locator('.engine-identity')).toContainText(
      engine === 'patricia' ? 'Patricia' : 'Stockfish',
    );

    const game = new Chess();
    game.move(await readMove(page, 'w', 0));

    for (const [index, [from, to]] of CARO_KANN_BLACK.entries()) {
      await playHumanMove(page, game, from, to);
      const reply = await readMove(page, 'w', index + 1);
      game.move(reply);
    }

    expect(await page.locator('#moveHistory .move-w').count()).toBeGreaterThanOrEqual(6);
  });
}
