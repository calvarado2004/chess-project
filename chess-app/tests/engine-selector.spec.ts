import { expect, test } from '@playwright/test';

test('Patricia and Stockfish 19 both play as White in the local game', async ({ page }) => {
  await page.goto('/local');

  expect(await page.evaluate(() => self.crossOriginIsolated)).toBe(true);

  await page.selectOption('#engine', 'patricia');
  await page.selectOption('#gameMode', 'hbe');
  await expect(page.locator('#moveHistory .move-w').first()).not.toHaveText('', { timeout: 20_000 });

  await page.selectOption('#engine', 'stockfish');
  await expect(page.locator('#moveHistory .move-w').first()).not.toHaveText('', { timeout: 20_000 });
});
