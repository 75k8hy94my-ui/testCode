import { test, expect } from '@playwright/test';

test('guest assigns stable unique names, preserves manual titles and can search by the assigned name', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('testCode.guestMode.v1', '1');
    if (localStorage.getItem('videoAutoTitleFixture')) return;
    localStorage.setItem('videoAutoTitleFixture', '1');
    localStorage.setItem('testCode.guest.v1.local.mangaReaderVideos', JSON.stringify([
      { id: 'a', title: '', url: 'https://example.com/video-a.mp4', addedAt: 1 },
      { id: 'b', title: ' ', url: 'https://example.com/video-b.mp4', addedAt: 2 },
      { id: 'c', title: '手入力の動画', url: 'https://example.com/video-c.mp4', addedAt: 3 },
    ]));
    localStorage.setItem('testCode.guest.v1.local.mangaReaderVideoMeta', JSON.stringify({ a: { favorite: true } }));
  });
  await page.goto('video.html');
  const title = id => page.locator('.vl-card[data-video-id="' + id + '"] .videoCardTitle');
  await expect(title('a')).toHaveText(/^[ぁ-んァ-ヶ一-龠ー]{5,}$/u);
  await expect(title('b')).toHaveText(/^[ぁ-んァ-ヶ一-龠ー]{5,}$/u);
  const [a, b] = await Promise.all([title('a').textContent(), title('b').textContent()]);
  expect(a).not.toBe(b);
  await expect(title('c')).toHaveText('手入力の動画');
  const data = await page.evaluate(() => JSON.parse(localStorage.getItem('mangaReaderVideoMeta')));
  expect(data.a).toMatchObject({ favorite: true, autoTitle: a });
  expect(data.b.autoTitle).toBe(b);
  expect(data.c).toBeUndefined();
  await page.reload();
  await expect(title('a')).toHaveText(a);
  await expect(title('b')).toHaveText(b);
  await page.getByRole('button', { name: '開いているページを検索' }).click();
  await page.locator('#testcodeContextSearchInput').fill(a);
  await expect(title('a')).toBeVisible();
  await expect(title('b')).toHaveCount(0);
});
