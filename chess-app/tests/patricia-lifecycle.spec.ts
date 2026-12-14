import { expect, test } from '@playwright/test';

test('Patricia survives repeated new games and engine switches', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/local');
  await page.selectOption('#engine', 'patricia');
  await page.selectOption('#strength', 'elo-800');
  await expect(page.locator('.stockfish-status')).toContainText('Ready', { timeout: 20_000 });

  for (let game = 0; game < 8; game++) {
    await page.locator('[data-square="e2"]').click();
    await page.locator('[data-square="e4"]').click();
    await expect(page.locator('#moveHistory .move-b').first()).not.toHaveText('', { timeout: 20_000 });

    await page.locator('[data-square="g1"]').click();
    await page.locator('[data-square="f3"]').click();
    await expect(page.locator('#moveHistory .move-b').nth(1)).not.toHaveText('', { timeout: 20_000 });

    await expect(page.locator('.stockfish-status')).not.toContainText('Error');
    await page.getByRole('button', { name: 'New Game' }).click();
    await expect(page.locator('.stockfish-status')).toContainText('Ready', { timeout: 20_000 });
  }

  for (let i = 0; i < 4; i++) {
    await page.selectOption('#engine', 'stockfish');
    await expect(page.locator('.stockfish-status')).toContainText('Ready', { timeout: 20_000 });
    await page.selectOption('#engine', 'patricia');
    await expect(page.locator('.stockfish-status')).toContainText('Ready', { timeout: 20_000 });
    await expect(page.locator('.stockfish-status')).not.toContainText('Error');
  }
});
