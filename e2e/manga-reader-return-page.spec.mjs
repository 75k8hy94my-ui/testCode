import { test, expect } from '@playwright/test';

const cover = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240"><rect width="160" height="240" fill="#336d70"/></svg>';

async function openGuestShelf(page, path = 'manga.html', seed = true) {
  await page.route(/supabase\.co|\/auth\/v1\/|\/rest\/v1\//i, route => route.abort());
  await page.route('https://manga-return-fixture.test/**', route =>
    route.fulfill({ contentType: 'image/svg+xml', body: cover }));
  await page.goto('index.html');
  await page.getByRole('button', { name: 'ログインせずに使う' }).click();
  await expect(page).toHaveURL(/home\.html$/);
  await expect(page.locator('html')).toHaveAttribute('data-guest-mode', 'true');
  if (seed) await seedExamples(page);
  await page.goto(path);
}

async function seedExamples(page) {
  await page.evaluate(() => {
    const items = Array.from({ length: 60 }, (_, index) => {
      const id = 'manga-return-' + index;
      const url = 'https://manga-return-fixture.test/' + id;
      return { id, title: 'Pagination test item ' + index, url: url + '-1.jpg',
        pages: [url + '-1.jpg', url + '-2.jpg'], addedAt: 10000 - index };
    });
    localStorage.setItem('mangaReaderSavedItems', JSON.stringify(items));
  });
}

async function openReaderOnPageThree(page) {
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('3 / 3');
  await page.locator('[data-manga-item-id="manga-return-50"] .book-cover').click();
  await expect(page).toHaveURL(/reader\.html\?item=manga-return-50&shelfPage=3$/);
  await expect(page.locator('#pageLabel')).toHaveText('1 / 2');
}

test('closing the reader after the last image restores the originating bookshelf page', async ({ page }) => {
  await openGuestShelf(page);
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('1 / 3');
  const next = page.locator('#bookshelfNextBtn');
  const initialHistoryLength = await page.evaluate(() => history.length);
  await next.click();
  await expect(page).toHaveURL(/manga\.html\?page=2$/);
  await next.click();
  await expect(page).toHaveURL(/manga\.html\?page=3$/);
  expect(await page.evaluate(() => history.length)).toBe(initialHistoryLength);
  await openReaderOnPageThree(page);
  await page.locator('#nextBtn').click();
  await expect(page.locator('#pageLabel')).toHaveText('2 / 2');
  await page.locator('#closeBtn').click();
  await expect(page).toHaveURL(/manga\.html\?page=3$/);
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('3 / 3');
  await expect(page.locator('[data-manga-item-id="manga-return-50"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('mangaReaderLastPage'))['item:manga-return-50'].wasLast)).toBe(true);
  await page.reload();
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('3 / 3');
});

test('Browser Back restores the source shelf page, with other URL parameters intact', async ({ page }) => {
  await openGuestShelf(page, 'manga.html?mangaReturnFixture=1&page=2');
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('2 / 3');
  await page.locator('#bookshelfNextBtn').click();
  await expect(page).toHaveURL(/manga\.html\?mangaReturnFixture=1&page=3$/);
  await openReaderOnPageThree(page);
  await page.locator('#nextBtn').click();
  await expect(page.locator('#pageLabel')).toHaveText('2 / 2');
  await page.goBack();
  await expect(page).toHaveURL(/manga\.html\?mangaReturnFixture=1&page=3$/);
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('3 / 3');
  await page.evaluate(() => window.HomeProfileSPA.renderRoute());
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('3 / 3');
  // A user-initiated search intentionally starts at the first page.
  await page.locator('#shelfSearchInput').fill('Pagination test item 50');
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('1 / 1');
  await expect(page).toHaveURL(/manga\.html\?mangaReturnFixture=1$/);
});


test('an empty initial mount does not discard the requested page before data is available', async ({ page }) => {
  await openGuestShelf(page, 'manga.html?page=3', false);
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('1 / 1');
  await expect(page).toHaveURL(/manga\.html\?page=3$/);
  await seedExamples(page);
  await page.evaluate(() => window.HomeProfileSPA.renderRoute());
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('3 / 3');
  // Only actual data determines whether the requested page can be displayed.
  await page.goto('manga.html?page=25');
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('3 / 3');
  await page.locator('#bookshelfPrevBtn').click();
  await expect(page).toHaveURL(/manga\.html\?page=2$/);
  await expect(page.locator('#bookshelfPageLabel')).toHaveText('2 / 3');
});
