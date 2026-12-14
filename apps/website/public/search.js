import { isFreePrice, isPaidPrice } from '/pico.js';

const $ = id => document.getElementById(id);

const copy = {
  en: {
    searching: 'Searching…',
    empty: 'No apps found. Try another name.',
    filteredEmpty: 'No apps match these filters.',
    failed: 'Search is unavailable. Please try again later.',
    open: 'Open',
    app: 'App / publisher',
    version: 'Version',
    category: 'Category',
    rating: 'Rating',
    price: 'Price',
    updated: 'Updated',
    free: 'Free',
  },
  'zh-CN': {
    searching: '正在搜索…',
    empty: '没有找到应用，试试其他名称。',
    filteredEmpty: '没有符合筛选条件的应用。',
    failed: '暂时无法搜索，请稍后重试。',
    open: '打开',
    app: '应用 / 发行商',
    version: '版本',
    category: '分类',
    rating: '评分',
    price: '价格',
    updated: '更新',
    free: '免费',
  },
};

const locale = document.documentElement.lang === 'zh-CN' ? 'zh-CN' : 'en';
const t = key => copy[locale][key] ?? copy.en[key] ?? key;
const params = new URLSearchParams(location.search);
const base = locale === 'en' ? '/en' : '';
const ICON_PLACEHOLDER = '/icon-placeholder.svg';
const DEVICE_CODES = ['B3110', 'A9210', 'A8A10', 'A8110', 'A7H10'];
const DEFAULT_DEVICE = 'A9210';
let region = params.get('region') === 'cn' ? 'cn'
  : params.get('region') === 'global' ? 'global'
    : localStorage.getItem('pico-store-region') === 'global' ? 'global'
      : localStorage.getItem('pico-store-region') === 'cn' ? 'cn'
        : locale === 'zh-CN' ? 'cn' : 'global';
const storedDevice = localStorage.getItem('pico-store-device');
let device = DEVICE_CODES.includes(params.get('device') || '') ? params.get('device')
  : DEVICE_CODES.includes(storedDevice || '') ? storedDevice
    : DEFAULT_DEVICE;
let priceFilter = localStorage.getItem('pico-store-price-filter');
if (!['all', 'free', 'paid'].includes(priceFilter)) priceFilter = 'all';
let categoryFilter = 'all';
let sortMode = 'comprehensive';
let searchItems = [];
let searchToken = 0;

let catalog = [];
try { catalog = JSON.parse($('catalog-data')?.textContent || '[]'); } catch { catalog = []; }
if (!Array.isArray(catalog)) catalog = [];
const slugs = Object.fromEntries(catalog.filter(item => item.state?.slug).map(item => [item.itemId, item.state.slug]));

function safeImage(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname ? url.href : null;
  } catch { return null; }
}

function detailHref(item) {
  const slug = slugs[item.itemId];
  if (slug) return `${base}/apps/${slug}/?region=${region}&device=${device}&from=search`;
  const query = new URLSearchParams({ itemId: item.itemId, package: item.packageName, region, device, from: 'search' });
  return `${base}/app/?${query}`;
}

function priceLabel(value) {
  const price = String(value ?? '').trim();
  if (/^0+(?:\.0+)?$/.test(price)) return t('free');
  if (!price) return '';
  // The search payload carries an amount but not a currency; the region
  // determines whether it is CNY or USD.
  return region === 'cn' ? `¥${price}` : `$${price}`;
}

function versionLabel(item) {
  if (item.appVersion) return item.appVersion;
  const code = Number(item.versionCode);
  return Number.isSafeInteger(code) && code > 0 && code < 1000000 ? `v${code}` : '—';
}

function genreList(value) {
  return String(value ?? '').split(/[,、·:：]/).map(part => part.trim()).filter(Boolean);
}

const CATEGORY_ALIASES = {
  sports: ['运动', 'Sports'],
  simulation: ['模拟', 'Simulation'],
  action: ['动作', 'Action'],
  shooter: ['射击', 'Shooting', 'Shooter'],
  adventure: ['冒险', 'Adventure'],
  puzzle: ['解谜', 'Puzzle'],
  casual: ['休闲', 'Casual'],
  relax: ['放松', 'Relaxation', 'Relax'],
  space: ['太空', 'Space'],
  explore: ['探索', 'Explore', 'Exploration'],
  role: ['角色', '角色扮演', 'Role', 'RPG'],
  play: ['扮演', '角色扮演', 'Role-playing', 'RPG'],
  strategy: ['策略', 'Strategy'],
  racing: ['竞速', 'Racing'],
  cartoon: ['卡通', 'Cartoon'],
  scifi: ['科幻', 'Sci-fi', 'Sci-Fi', 'Science Fiction'],
  horror: ['恐怖', 'Horror'],
  video: ['视频', 'Video'],
  music: ['音乐', 'Music'],
  social: ['社交', 'Social'],
  education: ['教育', 'Education'],
  news: ['新闻', 'News'],
};

function categoryMatches(item) {
  if (categoryFilter === 'all') return true;
  const aliases = (CATEGORY_ALIASES[categoryFilter] ?? []).map(alias => alias.toLowerCase());
  return genreList(item.genres).some(genre => {
    const value = genre.toLowerCase();
    return aliases.some(alias => value.includes(alias) || alias.includes(value));
  });
}

function numberValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function renderRegion() {
  for (const [id, value] of [['region-global', 'global'], ['region-cn', 'cn']]) {
    const element = $(id);
    if (!element) continue;
    element.setAttribute('aria-selected', String(region === value));
    element.classList.toggle('active', region === value);
  }
}

function renderDevice() {
  const select = $('device-select');
  if (select) select.value = device;
}

function syncLocation() {
  const url = new URL(location.href);
  url.searchParams.set('region', region);
  url.searchParams.set('device', device);
  history.replaceState(null, '', url);
}

function renderFilters() {
  const category = $('search-category');
  if (category) {
    if (![...category.options].some(option => option.value === categoryFilter)) categoryFilter = 'all';
    category.value = categoryFilter;
  }
  if ($('search-price')) $('search-price').value = priceFilter;
  if ($('search-sort')) $('search-sort').value = sortMode;
}

function priceMatches(item) {
  if (priceFilter === 'all') return true;
  return priceFilter === 'free' ? isFreePrice(item.price) : isPaidPrice(item.price);
}

function sortedResults(items) {
  if (sortMode === 'comprehensive') return [...items];
  const direction = sortMode === 'name' ? 1 : sortMode === 'price' ? 1 : -1;
  const collator = new Intl.Collator(locale === 'zh-CN' ? 'zh-CN' : 'en', { numeric: true, sensitivity: 'base' });
  return [...items].sort((left, right) => {
    let leftValue;
    let rightValue;
    if (sortMode === 'name') {
      leftValue = String(left.name ?? '');
      rightValue = String(right.name ?? '');
    } else if (sortMode === 'rating') {
      leftValue = numberValue(left.score);
      rightValue = numberValue(right.score);
    } else if (sortMode === 'price') {
      leftValue = numberValue(left.price);
      rightValue = numberValue(right.price);
    } else {
      leftValue = numberValue(left.updatedAt);
      rightValue = numberValue(right.updatedAt);
    }
    if (leftValue == null && rightValue == null) return collator.compare(String(left.name ?? ''), String(right.name ?? ''));
    if (leftValue == null || rightValue == null) return leftValue == null ? 1 : -1;
    const comparison = typeof leftValue === 'string'
      ? collator.compare(leftValue, rightValue)
      : leftValue - rightValue;
    if (comparison !== 0) return comparison * direction;
    return collator.compare(String(left.name ?? ''), String(right.name ?? ''));
  });
}

function createHeader() {
  const head = document.createElement('div');
  head.className = 'store-row store-row-head';
  for (const label of [t('app'), t('version'), t('category'), t('rating'), t('price'), t('updated')]) {
    head.append(el('span', '', label));
  }
  head.append(el('span', '', ''));
  return head;
}

function el(tag, className, text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function createRow(item, index) {
  const row = document.createElement('a');
  row.className = `store-row ${index % 2 ? 'store-row-alt' : 'store-row-base'}`;
  row.dataset.index = String(index);
  row.href = detailHref(item);

  const main = el('span', 'store-main');
  const art = el('span', 'store-art');
  const image = document.createElement('img');
  image.src = window.PicoStoreIcons?.url(item, region) || ICON_PLACEHOLDER;
  image.alt = '';
  image.dataset.picoIcon = item.itemId;
  image.dataset.picoPackage = item.packageName;
  image.dataset.picoRegion = region;
  const ownIcon = window.PicoStoreIcons?.iconLike(item.iconUrl) ? item.iconUrl : '';
  if (ownIcon) image.dataset.picoIconUrl = ownIcon;
  image.dataset.picoReady = image.getAttribute('src') === ICON_PLACEHOLDER ? 'false' : 'true';
  image.loading = index < 20 ? 'eager' : 'lazy';
  image.decoding = 'async';
  image.addEventListener('error', () => {
    image.src = ICON_PLACEHOLDER;
    image.dataset.picoReady = 'false';
  }, { once: true });
  art.append(image);
  window.PicoStoreIcons?.fallback?.(image, item.coverUrl);

  const naming = el('span', 'store-naming');
  const name = el('strong', '', item.name || item.packageName || '—');
  name.title = item.name || '';
  const publisher = el('small', '', item.publisher || '—');
  if (item.publisher) publisher.title = item.publisher;
  naming.append(name, publisher);
  main.append(art, naming);

  const versionText = versionLabel(item);
  const version = el('span', 'store-version', versionText);
  if (versionText !== '—') version.title = versionText;
  row.append(
    main,
    version,
    el('span', 'store-category', genreList(item.genres).join(' · ') || '—'),
    el('span', 'store-rating', typeof item.score === 'number' && Number.isFinite(item.score) ? `★ ${item.score.toFixed(1)}` : '—'),
    el('span', 'store-price', priceLabel(item.price) || '—'),
    el('span', 'store-updated', item.updatedAt ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(item.updatedAt * 1000)) : '—'),
    el('span', 'store-arrow', '↗'),
  );
  return row;
}

async function renderResults(items, filtered = false) {
  const container = $('search-results');
  container.replaceChildren();
  if ($('search-count')) $('search-count').textContent = String(items.length);
  if (!items.length) {
    $('search-status').textContent = filtered && searchItems.length ? t('filteredEmpty') : t('empty');
    return;
  }
  $('search-status').textContent = '';
  container.append(createHeader());
  items.forEach((item, index) => container.append(createRow(item, index)));
  window.PicoStoreIcons?.upgrade(items, { region, device, batchSize: 20 });
}

function applyFilters() {
  const filtered = searchItems
    .filter(categoryMatches)
    .filter(priceMatches);
  renderResults(sortedResults(filtered), true);
}

async function search() {
  const token = ++searchToken;
  const word = $('search-word').value.trim();
  if (!word) return;
  $('search-status').textContent = t('searching');
  const url = new URL(location.href);
  if (url.searchParams.get('q') !== word) {
    url.searchParams.set('q', word);
    history.replaceState(null, '', url);
  }
  try {
    const response = await fetch(`/api/search?region=${region}&device=${device}&q=${encodeURIComponent(word)}&lang=${locale === 'zh-CN' ? 'zh' : 'en'}`);
    if (!response.ok) throw new Error('search unavailable');
    const payload = await response.json();
    if (token !== searchToken) return;
    searchItems = Array.isArray(payload.items) ? payload.items : [];
    renderFilters();
    applyFilters();
  } catch {
    if (token !== searchToken) return;
    searchItems = [];
    $('search-results').replaceChildren();
    if ($('search-count')) $('search-count').textContent = '0';
    $('search-status').textContent = t('failed');
    renderFilters();
  }
}

$('search-form').addEventListener('submit', event => { event.preventDefault(); search(); });

$('search-category')?.addEventListener('change', event => {
  categoryFilter = event.target.value || 'all';
  if (searchItems.length) applyFilters();
});

$('search-price')?.addEventListener('change', event => {
  const next = ['free', 'paid'].includes(event.target.value) ? event.target.value : 'all';
  priceFilter = next;
  localStorage.setItem('pico-store-price-filter', priceFilter);
  renderFilters();
  if (searchItems.length || $('search-word').value.trim()) applyFilters();
});

$('search-sort')?.addEventListener('change', event => {
  sortMode = ['updated', 'rating', 'price', 'name'].includes(event.target.value) ? event.target.value : 'comprehensive';
  renderFilters();
  if (searchItems.length) applyFilters();
});

for (const [id, value] of [['region-global', 'global'], ['region-cn', 'cn']]) {
  $(id)?.addEventListener('click', () => {
    if (region === value) return;
    region = value;
    localStorage.setItem('pico-store-region', region);
    renderRegion();
    syncLocation();
    categoryFilter = 'all';
    searchToken += 1;
    searchItems = [];
    renderFilters();
    if ($('search-word').value.trim()) search();
    else $('search-status').textContent = '';
  });
}

$('device-select')?.addEventListener('change', event => {
  const next = DEVICE_CODES.includes(event.target.value) ? event.target.value : DEFAULT_DEVICE;
  if (next === device) return;
  device = next;
  localStorage.setItem('pico-store-device', device);
  renderDevice();
  syncLocation();
  categoryFilter = 'all';
  searchItems = [];
  renderFilters();
  if ($('search-word').value.trim()) search();
  else $('search-status').textContent = '';
});

renderRegion();
renderDevice();
renderFilters();
syncLocation();
const initialQuery = params.get('q');
if (initialQuery) {
  $('search-word').value = initialQuery;
  search();
}
