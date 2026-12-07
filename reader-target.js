(() => {
  'use strict';
  const SAVED_ITEMS_KEY = 'mangaReaderSavedItems';
  const LEGACY_TARGET_KEY = 'mangaReaderLastUrl';
  const QUERY_KEY = 'item';
  const BOOKSHELF_PAGE_QUERY = 'page';
  const RETURN_PAGE_QUERY = 'shelfPage';
  const text = (value) => String(value == null ? '' : value).trim();
  function itemResumeKey(itemId) { const id = text(itemId); if (!id) throw new Error('item id is required'); return `item:${id}`; }
  function normalizeBookshelfPage(value) {
    const raw = String(value ?? '');
    if (!/^[1-9][0-9]*$/.test(raw)) return 1;
    const number = Number(raw);
    return Number.isSafeInteger(number) ? number : 1;
  }
  function readQuery(locationLike, key) {
    if (!locationLike) return '';
    try { return new URL(locationLike.href || String(locationLike), 'https://reader.invalid/').searchParams.get(key); }
    catch (_) { return ''; }
  }
  function bookshelfPageFromLocation(locationLike = globalThis.location) {
    return normalizeBookshelfPage(readQuery(locationLike, BOOKSHELF_PAGE_QUERY));
  }
  function buildBookshelfReturnUrl(locationLike = globalThis.location) {
    const page = normalizeBookshelfPage(readQuery(locationLike, RETURN_PAGE_QUERY));
    return page > 1 ? `manga.html?${BOOKSHELF_PAGE_QUERY}=${page}` : 'manga.html';
  }
  function buildReaderUrl(itemId, base = 'reader.html', bookshelfPage = 1) {
    const id = text(itemId); if (!id) throw new Error('item id is required');
    const value = String(base);
    const separator = value.includes('?') ? '&' : '?';
    const page = normalizeBookshelfPage(bookshelfPage);
    const returnPage = page > 1 ? `&${RETURN_PAGE_QUERY}=${page}` : '';
    return `${value}${separator}${QUERY_KEY}=${encodeURIComponent(id)}${returnPage}`;
  }
  function itemIdFromLocation(locationLike = globalThis.location) {
    if (!locationLike) return '';
    try { return text(new URL(locationLike.href || String(locationLike), 'https://reader.invalid/').searchParams.get(QUERY_KEY)); } catch (_) { return ''; }
  }
  function readItems(storage = globalThis.localStorage) {
    try { const values = JSON.parse(storage?.getItem(SAVED_ITEMS_KEY) || '[]'); return Array.isArray(values) ? values : []; } catch (_) { return []; }
  }
  function resolveItem(itemId, storage = globalThis.localStorage) {
    const id = text(itemId); return id ? readItems(storage).find((item) => item && text(item.id) === id) || null : null;
  }
  function resolveTarget({ locationLike = globalThis.location, storage = globalThis.localStorage } = {}) {
    const itemId = itemIdFromLocation(locationLike);
    if (!itemId) return { kind: 'missing-id', source: 'query' };
    const item = resolveItem(itemId, storage);
    return item ? { kind: 'item', itemId, item, source: 'query' } : { kind: 'missing-item', itemId, source: 'query' };
  }
  function clearLegacyTarget(storage = globalThis.localStorage) { try { storage?.removeItem?.(LEGACY_TARGET_KEY); return true; } catch (_) { return false; } }
  const api = Object.freeze({ SAVED_ITEMS_KEY, QUERY_KEY, BOOKSHELF_PAGE_QUERY, bookshelfPageFromLocation, buildBookshelfReturnUrl, itemResumeKey, buildReaderUrl, itemIdFromLocation, readItems, resolveItem, resolveTarget, clearLegacyTarget });
  if (typeof self !== 'undefined') self.MangaReaderTarget = api;
  if (typeof window !== 'undefined') window.MangaReaderTarget = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
