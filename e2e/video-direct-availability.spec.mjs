import { test, expect } from '@playwright/test';

test('available filter hides only confirmed unavailable direct videos, and can recheck or reveal them', async ({ page }) => {
  const fixture = Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAIgEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggElTbuMU6uEHFO7a1OsggIK7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjIuMTIuMTAwV0GNTGF2ZjYyLjEyLjEwMESJiEBvQAAAAAAAFlSua8iuAQAAAAAAAD/XgQFzxYgFtX7y9aRW9JyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhAT3kNXgkLCBILqBGJqBAlWwhFW5gQESVMNn/HNzoGPAgGfImkWjh0VOQ09ERVJEh41MYXZmNjIuMTIuMTAwc3PWY8CLY8WIBbV+8vWkVvRnyKFFo4dFTkNPREVSRIeUTGF2YzYyLjI4LjEwMCBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAwLjI1MDAwMDAwMAAfQ7Z13+eBAKOkgQAAgDACAJ0BKiAAGAAARwiFhYiZhIgCAgAHkPPJwP7/q1CAo5mBAFMA0QEABRCsABgAHlf0DAAPmAD+9rkAo5mBAKcA0QEABRCsABgAHlf0DAAPmAD+9rkAHFO7a5G7j7OBALeK94EB8YIBpvCBAw==', 'base64');
  let repaired = false;
  await page.route('**/qa-video-cover.svg', route => route.fulfill({ contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="24"><rect width="32" height="24" fill="#276"/></svg>' }));
  await page.route('**/qa-video-available.webm', route => route.fulfill({ contentType: 'video/webm', body: fixture }));
  await page.route('**/qa-video-missing.webm', route => repaired
    ? route.fulfill({ contentType: 'video/webm', body: fixture })
    : route.fulfill({ status: 404, body: '' }));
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
    ]));
  });

  await page.goto('video.html');
  const card = id => page.locator('.vl-card[data-video-id="' + id + '"]');
  const toggle = page.getByRole('button', { name: '読み込めない直リンクを隠す' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(card('missing')).toBeVisible();
  await expect(card('ts')).toBeVisible();
  const stored = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('mangaReaderVideos')).map(({ id, url }) => ({ id, url })));
  const before = await stored();
  await toggle.click();
  await expect(card('missing')).toHaveCount(0);
  await expect(card('ts')).toHaveCount(0);
  await expect(card('ok')).toBeVisible();
  await expect(card('bookmark')).toBeVisible();
  await expect(page.locator('#videoLibraryAvailabilityStatus')).toContainText('2 件を非表示');
  expect(await stored()).toEqual(before);
  await toggle.click();
  await expect(card('missing')).toBeVisible();
  await expect(card('ts')).toBeVisible();
  await toggle.click();
  await expect(card('missing')).toHaveCount(0);
  repaired = true;
  await page.getByRole('button', { name: '再確認', exact: true }).click();
  await expect(card('missing')).toBeVisible();
  await expect(card('ts')).toHaveCount(0);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(card('missing')).toBeVisible();
  await expect(card('ts')).toHaveCount(0);
  expect(await stored()).toEqual(before);
});
