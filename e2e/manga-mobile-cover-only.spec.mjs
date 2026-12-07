import { test, expect } from '@playwright/test';

test('mobile shelf uses only an image, or existing metadata inside a failed cover; desktop keeps details below', async ({ page }) => {
  await page.route(/supabase\.co|\/auth\/v1\/|\/rest\/v1\//i, route => route.abort());
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#29625d"/><rect x="10" y="10" width="180" height="280" rx="6" fill="none" stroke="#f5d381" stroke-width="5"/><text x="100" y="94" text-anchor="middle" fill="white" font-size="26">LAKE</text></svg>';
  let allowRetry = false;
  await page.route('https://manga-cover-fixture.test/**', async route => {
    if (route.request().url().includes('working') || (allowRetry && route.request().url().includes('missing'))) {
      await route.fulfill({ contentType: 'image/svg+xml', body: svg });
    } else {
      await route.fulfill({ status: 404, body: 'not found' });
    }
  });
  await page.goto('index.html');
  await page.getByRole('button', { name: 'ログインせずに使う' }).click();
  await expect(page).toHaveURL(/home\.html$/);
  await expect(page.locator('html')).toHaveAttribute('data-guest-mode', 'true');
  await page.evaluate(() => {
    const entries = [
      { id: 'image-ok', title: '湖の書店', author: '空野', tags: ['旅'], file: 'working.jpg' },
      { id: 'image-fail', title: '雨の日の喫茶店', author: '雨宮はる', tags: ['日常', '読書'], file: 'missing.jpg' },
    ];
    localStorage.setItem('mangaReaderSavedItems', JSON.stringify(entries.map(({file, ...e}, i) => ({
      ...e, url: 'https://manga-cover-fixture.test/' + file,
      pages: ['https://manga-cover-fixture.test/' + file], addedAt: Date.now() - i
    }))));
  });
  await page.goto('manga.html');
  const ok = page.locator('[data-manga-item-id="image-ok"]');
  const bad = page.locator('[data-manga-item-id="image-fail"]');
  await expect(ok.locator('.book-cover > img')).toHaveAttribute('data-cover-state', 'loaded');
  await expect(bad.locator('.book-cover > img')).toHaveAttribute('data-cover-state', 'failed');
  await expect(ok.locator('.book-title')).toBeHidden();
  await expect(bad.locator('.book-title')).toHaveText('雨の日の喫茶店');
  await expect(bad.locator('.book-author')).toHaveText('雨宮はる');
  await expect(bad.locator('.book-tags')).toContainText('日常');
  const bounds = async ({ card, details, cover }) => {
    const [a, b, c] = await Promise.all([card.boundingBox(), details.boundingBox(), cover.boundingBox()]);
    return { a, b, c };
  };
  const { a, b, c } = await bounds({ card: bad, details: bad.locator('.book-details'), cover: bad.locator('.book-cover') });
  expect(b.y).toBeGreaterThan(c.y);
  expect(b.y + b.height).toBeLessThanOrEqual(c.y + c.height);
  expect(a.height).toBeCloseTo(c.height, 0);
  if (process.env.MANGA_COVER_SCREENSHOT) await page.screenshot({ path: process.env.MANGA_COVER_SCREENSHOT });
  const retry = bad.getByRole('button', { name: '画像を再読み込み' });
  await expect(retry).toBeVisible();
  allowRetry = true;
  await retry.click();
  await expect(bad.locator('.book-cover > img')).toHaveAttribute('data-cover-state', 'loaded');
  await expect(bad.locator('.book-title')).toBeHidden();
  expect((await bad.boundingBox()).height).toBeCloseTo(a.height, 0);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(ok.locator('.book-title')).toBeVisible();
  await expect(bad.locator('.book-title')).toBeVisible();
  const desktopCover = await ok.locator('.book-cover').boundingBox();
  const desktopTitle = await ok.locator('.book-title').boundingBox();
  expect(desktopTitle.y).toBeGreaterThanOrEqual(desktopCover.y + desktopCover.height);
});
