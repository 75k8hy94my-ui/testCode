import { test, expect } from '@playwright/test';

test('broken link health files confirmed failures but preserves slow or inconclusive videos', async ({ page }) => {
  const fixture = Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAIgEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggElTbuMU6uEHFO7a1OsggIK7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjIuMTIuMTAwV0GNTGF2ZjYyLjEyLjEwMESJiEBvQAAAAAAAFlSua8iuAQAAAAAAAD/XgQFzxYgFtX7y9aRW9JyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhAT3kNXgkLCBILqBGJqBAlWwhFW5gQESVMNn/HNzoGPAgGfImkWjh0VOQ09ERVJEh41MYXZmNjIuMTIuMTAwc3PWY8CLY8WIBbV+8vWkVvRnyKFFo4dFTkNPREVSRIeUTGF2YzYyLjI4LjEwMCBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAwLjI1MDAwMDAwMAAfQ7Z13+eBAKOkgQAAgDACAJ0BKiAAGAAARwiFhYiZhIgCAgAHkPPJwP7/q1CAo5mBAFMA0QEABRCsABgAHlf0DAAPmAD+9rkAo5mBAKcA0QEABRCsABgAHlf0DAAPmAD+9rkAHFO7a5G7j7OBALeK94EB8YIBpvCBAw==', 'base64');
  await page.route('**/qa-video-cover.svg', route => route.fulfill({ contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="24"><rect width="32" height="24" fill="#276"/></svg>' }));
  await page.route('**/qa-video-available.webm', route => route.fulfill({ contentType: 'video/webm', body: fixture }));
  await page.route('**/qa-video-missing.webm', route => route.fulfill({ status: 404, body: '' }));
  await page.route('**/qa-no-video-page', route => route.fulfill({ contentType: 'text/html', body: '<title>Bookmark</title>' }));
  await page.route('**/qa-temporarily-unavailable.webm', route => route.fulfill({ status: 503, body: '' }));
  await page.route('**/qa-opened-missing.webm', route => route.fulfill({ status: 404, body: '' }));
  await page.route('**/qa-video-ts/001.ts', route => route.fulfill({ status: 410, body: '' }));
  await page.addInitScript(() => {
    sessionStorage.setItem('testCode.guestMode.v1', '1');
    const key = 'testCode.guest.v1.local.mangaReaderVideos';
    if (localStorage.getItem(key)) return;
    const base = location.origin;
    const cover = base + '/qa-video-cover.svg';
    localStorage.setItem(key, JSON.stringify([
      { id:'ok', title:'Playable video', url: base + '/qa-video-available.webm', thumbnailUrl:cover, addedAt:1 },
      { id:'missing', title:'Unavailable with thumbnail', url: base + '/qa-video-missing.webm', thumbnailUrl:cover, addedAt:2 },
      { id:'ts', title:'Unavailable TS', url: base + '/qa-video-ts/001.ts#ts=1-6', thumbnailUrl:cover, addedAt:3 },
      { id:'bookmark', title:'Plain bookmark', url: base + '/qa-no-video-page', addedAt:4 },
      { id:'temporary', title:'Temporary failure', url: base + '/qa-temporarily-unavailable.webm', thumbnailUrl:cover, addedAt:5 },
      { id:'opened', title:'Not found on open', url: base + '/qa-opened-missing.webm', thumbnailUrl:cover, addedAt:6 },
    ]));
  });

  const records = () => page.evaluate(() => {
    const read = (key, fallback) => JSON.parse(localStorage.getItem('mangaReader' + key) ?? fallback);
    return { videos: read('Videos', '[]'), folders: read('VideoFolders', '[]'), meta: read('VideoMeta', '{}') };
  });
  await page.goto('video-player.html?id=opened');
  await expect(page.getByText('「リンク切れ」フォルダに移動しました。')).toBeVisible();
  const individual = await records();
  const brokenId = individual.folders.find(f => f.name === 'リンク切れ').id;
  expect(individual.meta.opened.folderId).toBe(brokenId);

  await page.goto('video.html');
  const card = id => page.locator('.vl-card[data-video-id="' + id + '"]');
  const check = page.getByRole('button', { name: 'リンク切れを一括確認' });
  await expect(check).toBeEnabled();
  await expect(page.getByRole('button', { name: '読み込めない直リンクを隠す' })).toHaveCount(0);
  await check.click();
  await expect(page.locator('#videoLibraryAvailabilityStatus')).toContainText('リンク切れ 3件（移動 2件）');
  await expect(page.locator('#videoLibraryAvailabilityStatus')).toContainText('確認不可 2件');
  await expect(card('ok')).toBeVisible();
  await expect(card('bookmark')).toBeVisible();
  await expect(card('temporary')).toBeVisible();
  const checked = await records();
  const storedIds = obj => obj.videos.map(({ id, url }) => [id, url]);
  expect(storedIds(checked)).toEqual(storedIds(individual));
  expect(checked.folders.filter(f => f.name === 'リンク切れ')).toHaveLength(1);
  for (const id of ['missing', 'ts', 'opened']) {
    expect(checked.meta[id].folderId).toBe(brokenId);
    expect(checked.meta[id].hidden).not.toBe(true);
  }
  for (const id of ['temporary', 'ok', 'bookmark']) expect(checked.meta[id]?.folderId).not.toBe(brokenId);
  await page.locator('#videoLibraryFolder').selectOption(brokenId);
  await expect(card('missing')).toBeVisible();
  await expect(card('ts')).toBeVisible();
  await expect(card('opened')).toBeVisible();
  await expect(card('temporary')).toHaveCount(0);
});
