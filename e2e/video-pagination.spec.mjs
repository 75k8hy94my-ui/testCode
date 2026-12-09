import { test, expect } from '@playwright/test';

test('video list paginates filtered results, animates turns, and supports desktop and mobile navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route(/supabase\.co|\/auth\/v1\/|\/rest\/v1\//i, route => route.abort());
  await page.goto('index.html');
  await page.getByRole('button', { name: 'ログインせずに使う' }).click();
  await page.locator('#desktopNavVideo').click();
  await expect(page.locator('#videoLibraryApp')).toBeVisible();

  await page.evaluate(() => {
    localStorage.setItem('mangaReaderVideos', JSON.stringify(Array.from({ length: 26 }, (_, index) => ({
      id: `pager-${index + 1}`,
      title: `ページ確認動画 ${index + 1}`,
      url: `https://example.test/video/${index + 1}`,
      a: 'example',
      b: String(index + 1),
      addedAt: index + 1,
    }))));
    localStorage.setItem('mangaReaderVideoMeta', '{}');
    localStorage.setItem('mangaReaderVideoFolders', '[]');
    window.MangaReaderVideoLibrary.init(window.MangaReaderMediaAccess);
  });

  const pager = page.locator('#videoLibraryPagination');
  await expect(page.locator('.vl-card')).toHaveCount(25);
  await expect(pager).toBeVisible();
  await expect(page.locator('#videoLibraryPageLabel')).toHaveText('1 / 2');
  await expect(page.locator('#videoLibraryPrevPage')).toBeDisabled();
  await expect(page.locator('#videoLibraryNextPage')).toBeEnabled();
  await expect(pager).toHaveCSS('position', 'fixed');
  await expect(pager).toHaveCSS('backdrop-filter', /blur\(30px\)/);
  await page.evaluate(() => {
    window.videoPagerAnimationCount = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      window.videoPagerAnimationCount += 1;
      return animate.apply(this, args);
    };
  });

  await page.locator('#videoLibraryNextPage').click();
  await expect(page.locator('#videoLibraryPageLabel')).toHaveText('2 / 2');
  await expect(page.locator('.vl-card')).toHaveCount(1);
  await expect(page.locator('#videoLibraryNextPage')).toBeDisabled();
  await expect.poll(() => page.evaluate(() => window.videoPagerAnimationCount)).toBe(1);
  await expect(page.locator('.vl-slide-track')).toHaveCount(0);
  await page.locator('#videoLibraryPrevPage').click();
  await expect(page.locator('#videoLibraryPageLabel')).toHaveText('1 / 2');
  await expect(page.locator('.vl-card')).toHaveCount(25);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const target = document.querySelector('.vl-open');
    const rect = target.getBoundingClientRect();
    const makeTouch = (x, y) => new Touch({ identifier: 7, target, clientX: x, clientY: y });
    const dispatch = (type, x, y, changed = false) => target.dispatchEvent(new TouchEvent(type, {
      bubbles: true,
      cancelable: true,
      touches: type === 'touchend' ? [] : [makeTouch(x, y)],
      changedTouches: changed ? [makeTouch(x, y)] : [],
    }));
    const x = rect.left + Math.max(100, rect.width / 2);
    const y = rect.top + Math.min(70, rect.height / 2);
    dispatch('touchstart', x, y);
    dispatch('touchmove', x - 120, y);
    dispatch('touchend', x - 120, y, true);
  });
  await expect(page.locator('#videoLibraryPageLabel')).toHaveText('2 / 2');
  await expect(page.locator('.vl-card')).toHaveCount(1);

  await expect(page.locator('#videoLibrarySearch')).toBeHidden();
  await page.locator('#mobileNavSearch').click();
  await page.locator('#testcodeContextSearchInput').fill('ページ確認動画 1');
  await expect(page.locator('#videoLibraryCount')).toHaveText('11 / 26件');
  await expect(page.locator('#videoLibraryPageLabel')).toHaveText('1 / 1');
  await expect(pager).toBeHidden();

  await page.locator('#testcodeContextSearchInput').fill('no matching video');
  await expect(page.locator('#videoLibraryCount')).toHaveText('0 / 26件');
  await expect(pager).toBeHidden();
  await expect(page.locator('.vl-empty')).toBeVisible();
});

test('remounting and leaving the video list cancel in-flight page animations', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route(/supabase\.co|\/auth\/v1\/|\/rest\/v1\//i, route => route.abort());
  await page.goto('index.html');
  await page.getByRole('button', { name: 'ログインせずに使う' }).click();
  await page.locator('#desktopNavVideo').click();
  await expect(page.locator('#videoLibraryApp')).toBeVisible();
  await page.evaluate(() => {
    localStorage.setItem('mangaReaderVideos', JSON.stringify(Array.from({ length: 26 }, (_, index) => ({
      id: `detach-${index}`,
      title: `Video ${index}`,
      url: `https://example.test/video/${index}`,
      addedAt: index + 1,
    }))));
    window.MangaReaderVideoLibrary.refreshFromStorage();
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (this.classList.contains('vl-slide-track')) {
        animation.pause();
        window.listPageAnimation = animation;
      }
      return animation;
    };
  });

  await page.locator('#videoLibraryNextPage').click();
  await expect.poll(() => page.evaluate(() => window.listPageAnimation?.playState)).toBe('paused');
  await page.evaluate(() => window.HomeProfileSPA.renderRoute());
  await expect.poll(() => page.evaluate(() => window.listPageAnimation?.playState)).toBe('idle');
  await expect(page.locator('#videoLibraryPageLabel')).toHaveText('2 / 2');
  await expect(page.locator('.vl-slide-track')).toHaveCount(0);

  const card = await page.locator('.vl-card').elementHandle();
  await page.evaluate(() => window.HomeProfileSPA.renderRoute());
  await expect(page.locator('.vl-card')).toBeVisible();
  expect(await card.evaluate(node => node === document.querySelector('.vl-card'))).toBe(true);

  await page.locator('#videoLibraryPrevPage').click();
  await expect.poll(() => page.evaluate(() => window.listPageAnimation?.playState)).toBe('paused');
  await page.locator('#desktopNavHome').click();
  await expect(page).toHaveURL(/home\.html$/);
  await expect(page.locator('#videoListSection')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.listPageAnimation?.playState)).toBe('idle');
});

test('domain visibility toggles multiple registered hosts without modifying video records', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(/supabase\.co|\/auth\/v1\/|\/rest\/v1\//i, route => route.abort());
  await page.goto('index.html');
  await page.getByRole('button', { name: 'ログインせずに使う' }).click();
  await page.goto('video.html');
  await expect(page.locator('#videoLibraryApp')).toBeVisible();
  await page.evaluate(() => {
    localStorage.setItem('mangaReaderVideos', JSON.stringify([
      { id:'domain-a', title:'Alpha', url:'https://www.alpha.test/a', addedAt:1 },
      { id:'domain-b', title:'Beta', url:'https://beta.test/b', addedAt:2 },
      { id:'domain-c', title:'Alpha second', url:'https://alpha.test/c', addedAt:3 },
    ]));
    localStorage.setItem('mangaReaderVideoMeta', '{}');
    window.MangaReaderVideoLibrary.refreshFromStorage();
  });
  const original = await page.evaluate(() => localStorage.getItem('mangaReaderVideos'));
  await page.locator('#videoLibraryDomainSummary').click();
  await expect(page.locator('.vl-card')).toHaveCount(3);
  await page.getByRole('checkbox', { name:'alpha.test (2件)', exact:true }).uncheck();
  await expect(page.locator('.vl-card')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.vl-card')).toHaveCount(1);
  await expect(page.locator('.vl-card[data-video-id="domain-b"]')).toBeVisible();
  await page.locator('#videoLibraryDomainSummary').click();
  await expect(page.getByRole('checkbox', { name:'alpha.test (2件)', exact:true })).not.toBeChecked();
  await page.getByRole('button', { name:'すべて非表示', exact:true }).click();
  await expect(page.locator('.vl-card')).toHaveCount(0);
  await page.getByRole('checkbox', { name:'alpha.test (2件)', exact:true }).check();
  await expect(page.locator('.vl-card')).toHaveCount(2);
  await page.getByRole('button', { name:'すべて表示', exact:true }).click();
  await expect(page.locator('.vl-card')).toHaveCount(3);
  expect(await page.evaluate(() => localStorage.getItem('mangaReaderVideos'))).toBe(original);
});

test('domain preferences carry over to a second independent browser through the vault payload', async ({ browser, page }) => {
  const first = page.context();
  const second = await browser.newContext();
  const videos = [
    { id:'synced-a', title:'Alpha', url:'https://alpha.test/a', addedAt:1 },
    { id:'synced-b', title:'Beta', url:'https://beta.test/b', addedAt:2 },
  ];
  async function openGuest(context, tab) {
    await context.route(/supabase\.co|\/auth\/v1\/|\/rest\/v1\//i, route => route.abort());
    await tab.goto('index.html');
    await tab.getByRole('button', { name: 'ログインせずに使う' }).click();
    await tab.goto('video.html');
    await expect(tab.locator('#videoLibraryApp')).toBeVisible();
  }
  try {
    await openGuest(first, page);
    await page.evaluate(entries => {
      localStorage.setItem('mangaReaderVideos', JSON.stringify(entries));
      window.MangaReaderVideoLibrary.refreshFromStorage();
    }, videos);
    await page.locator('#videoLibraryDomainSummary').click();
    await page.locator('#videoLibraryDomains input[value="alpha.test"]').uncheck();
    await expect(page.locator('.vl-card')).toHaveCount(1);
    const snapshot = await page.evaluate(() => window.MangaVaultPayload.buildFromLocalStorage());
    expect(snapshot.videoDomainVisibility).toEqual({ 'alpha.test': false });

    const other = await second.newPage();
    await openGuest(second, other);
    await other.evaluate(payload => {
      window.MangaVaultPayload.applyToLocalStorage(payload);
      document.dispatchEvent(new CustomEvent('manga-vault-payload-applied'));
    }, snapshot);
    await expect(other.locator('.vl-card')).toHaveCount(1);
    await expect(other.locator('.vl-card[data-video-id="synced-b"]')).toBeVisible();

    await other.locator('#videoLibraryDomainSummary').click();
    await other.locator('#videoLibraryDomains input[value="alpha.test"]').check();
    await expect(other.locator('.vl-card')).toHaveCount(2);
    const updated = await other.evaluate(() => window.MangaVaultPayload.buildFromLocalStorage());
    expect(updated.videoDomainVisibility).toEqual({ 'alpha.test': true });
    await page.evaluate(payload => {
      window.MangaVaultPayload.applyToLocalStorage(payload);
      document.dispatchEvent(new CustomEvent('manga-vault-payload-applied'));
    }, updated);
    await expect(page.locator('.vl-card')).toHaveCount(2);
    expect(updated.videos).toEqual(videos);
  } finally {
    await second.close();
  }
});
