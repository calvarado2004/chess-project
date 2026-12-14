import { expect, test } from '@playwright/test';

for (const engine of ['patricia', 'stockfish'] as const) {
  test(`${engine} answers as White and Black across multiple moves`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/local');
    await page.selectOption('#engine', engine);
    await page.selectOption('#strength', 'elo-800');

    // Engine as White: it must move first, then answer each human Black move.
    await page.selectOption('#gameMode', 'hbe');
    await expect(page.locator('#moveHistory .move-w').first()).not.toHaveText('', { timeout: 20_000 });
    await expect(page.locator('.engine-identity')).toContainText(engine === 'patricia' ? 'Patricia' : 'Stockfish');

    await page.locator('[data-square="e7"]').click();
    await page.locator('[data-square="e5"]').click();
    await expect(page.locator('#moveHistory .move-w').nth(1)).not.toHaveText('', { timeout: 20_000 });

    await page.locator('[data-square="b8"]').click();
    await page.locator('[data-square="c6"]').click();
    await expect(page.locator('#moveHistory .move-w').nth(2)).not.toHaveText('', { timeout: 20_000 });

    // Switch sides and engine, then repeat as Black.
    await page.selectOption('#gameMode', 'hwe');
    await page.selectOption('#engine', engine === 'patricia' ? 'stockfish' : 'patricia');
    await expect(page.locator('.stockfish-status')).toContainText('Ready', { timeout: 20_000 });
    await page.selectOption('#engine', engine);
    await expect(page.locator('.stockfish-status')).toContainText('Ready', { timeout: 20_000 });

    await page.locator('[data-square="e2"]').click();
    await page.locator('[data-square="e4"]').click();
    await expect(page.locator('#moveHistory .move-b').first()).not.toHaveText('', { timeout: 20_000 });

    await page.locator('[data-square="g1"]').click();
    await page.locator('[data-square="f3"]').click();
    await expect(page.locator('#moveHistory .move-b').nth(1)).not.toHaveText('', { timeout: 20_000 });

    expect(errors).toEqual([]);
  });
}
