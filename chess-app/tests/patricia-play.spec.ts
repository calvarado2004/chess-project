import { expect, test } from '@playwright/test';

for (const engine of ['patricia', 'stockfish'] as const) {
  test(`${engine} answers three consecutive human moves`, async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (error) => consoleErrors.push(error.message));

    await page.goto('/local');
    await page.selectOption('#engine', engine);
    await page.selectOption('#strength', 'elo-800');

    await expect(page.locator('.stockfish-status')).toContainText('Ready', { timeout: 20_000 });
    await expect(page.locator('.engine-identity')).toContainText(
      engine === 'patricia' ? 'Patricia' : 'Stockfish',
      { timeout: 20_000 },
    );

    const humanMove = async (from: string, to: string, replyIndex: number) => {
      await page.locator(`[data-square="${from}"]`).click();
      await page.locator(`[data-square="${to}"]`).click();
      await expect(page.locator('#moveHistory .move-b').nth(replyIndex)).not.toHaveText('', {
        timeout: 20_000,
      });
    };

    await humanMove('e2', 'e4', 0);
    await humanMove('g1', 'f3', 1);
    await humanMove('f1', 'c4', 2);

    expect(consoleErrors).toEqual([]);
    expect(await page.locator('#moveHistory .move-b').count()).toBeGreaterThanOrEqual(3);
  });
}
