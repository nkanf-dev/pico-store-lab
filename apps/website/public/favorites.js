const $ = id => document.getElementById(id);

const copy = {
  en: {
    loading: 'Syncing saved app details…',
    syncFailed: 'Could not sync app details. Showing the saved names instead.',
    empty: 'No favorites yet. Open an app and choose “Add to favorites ☆” to keep it here.',
    filteredEmpty: 'No favorites match these filters.',
    browse: 'Browse all apps ↗',
    app: 'App / publisher',
    region: 'Region',
    version: 'Version',
    category: 'Category',
    rating: 'Rating',
    price: 'Price',
    updated: 'Updated',
    free: 'Free',
    regionAll: 'All regions',
    regionGlobal: 'Global',
    regionCn: 'China',
  },
  'zh-CN': {
    loading: '正在同步收藏的应用信息…',
    syncFailed: '暂时无法同步应用信息，先显示已保存的名称。',
    empty: '还没有收藏。打开任意应用详情，点“加入收藏 ☆”就会出现在这里。',
    filteredEmpty: '没有符合筛选条件的收藏。',
    browse: '去全部应用看看 ↗',
    app: '应用 / 发行商',
    region: '区域',
    version: '版本',
    category: '分类',
    rating: '评分',
    price: '价格',
    updated: '更新',
    free: '免费',
    regionAll: '全部区域',
    regionGlobal: '全球',
    regionCn: '中国',
  },
};

const locale = document.documentElement.lang === 'zh-CN' ? 'zh-CN' : 'en';
const t = key => copy[locale][key] ?? copy.en[key] ?? key;
const FAVORITES_KEY = 'pico-store-favorites';
const ICON_PLACEHOLDER = '/icon-placeholder.svg';
const ICON_BATCH = 20;
const params = new URLSearchParams(location.search);
const DEVICE_CODES = ['B3110', 'A9210', 'A8A10', 'A8110', 'A7H10'];
const DEFAULT_DEVICE = 'A9210';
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

const storedRegion = localStorage.getItem('pico-store-region');
let region = params.get('region') === 'cn' ? 'cn'
  : params.get('region') === 'global' ? 'global'
    : storedRegion === 'global' ? 'global'
      : storedRegion === 'cn' ? 'cn'
        : locale === 'zh-CN' ? 'cn' : 'global';
const storedDevice = localStorage.getItem('pico-store-device');
let device = DEVICE_CODES.includes(params.get('device') || '') ? params.get('device')
  : DEVICE_CODES.includes(storedDevice || '') ? storedDevice
    : DEFAULT_DEVICE;

let regionFilter = 'all';
let categoryFilter = 'all';
let priceFilter = 'all';
let sortMode = 'comprehensive';
let textFilter = '';
let appsByContext = new Map();
let loading = false;
let loadToken = 0;
let favorites = readFavorites();

const catalog = readCatalog();
const slugs = Object.fromEntries(catalog.filter(item => item.state?.slug).map(item => [String(item.itemId), item.state.slug]));

function readCatalog() {
  try {
    const parsed = JSON.parse(document.getElementById('catalog-data')?.textContent || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

function normalizeKey(value) {
  return String(value ?? '').trim();
}

function validRegion(value) {
  return value === 'global' || value === 'cn' ? value : '';
}

function validDevice(value) {
  return DEVICE_CODES.includes(value) ? value : '';
}

function favoriteContext(item) {
  return {
    region: validRegion(item?.region) || region,
    device: validDevice(item?.device) || DEFAULT_DEVICE,
  };
}

function contextKey(regionValue, deviceValue) {
  return `${regionValue}:${deviceValue}`;
}

function favoriteKey(item) {
  const identity = normalizeKey(item?.itemId) || normalizeKey(item?.packageName).toLowerCase();
  return `${identity}|${item?.region || ''}`;
}

function matchesItem(saved, app) {
  if (normalizeKey(saved.itemId) && normalizeKey(saved.itemId) === normalizeKey(app.itemId)) return true;
  const savedPackage = normalizeKey(saved.packageName).toLowerCase();
  const appPackage = normalizeKey(app.packageName).toLowerCase();
  return Boolean(savedPackage && appPackage && savedPackage === appPackage);
}

function readFavorites() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    return raw
      .filter(item => item && (item.itemId || item.packageName))
      .map(item => ({
        ...item,
        itemId: normalizeKey(item.itemId),
        packageName: normalizeKey(item.packageName),
        name: String(item.name ?? ''),
        region: validRegion(item.region),
        device: validDevice(item.device),
      }))
      .filter(item => {
        const key = favoriteKey(item);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .reverse();
  } catch { return []; }
}

function refreshFavorites() {
  const next = readFavorites();
  favorites = next;
  render();
  if (favorites.length && !loading) load(true);
}

function genreList(value) {
  return String(value ?? '').split(/[,、·:：]/).map(part => part.trim()).filter(Boolean);
}

function priceLabel(item) {
  const value = String(item.price ?? '').trim();
  if (/^0+(?:\.0+)?$/.test(value)) return t('free');
  if (!value) return '—';
  if (item.currency === 'CNY') return `¥${value}`;
  if (item.currency === 'USD') return `$${value}`;
  return (item.region || region) === 'cn' ? `¥${value}` : `$${value}`;
}

function versionLabel(item) {
  if (item.appVersion) return item.appVersion;
  const code = Number(item.versionCode);
  return Number.isSafeInteger(code) && code > 0 && code < 1000000 ? `v${code}` : '—';
}

function regionLabel(value) {
  if (value === 'cn') return t('regionCn');
  if (value === 'global') return t('regionGlobal');
  return '';
}

function detailHref(item) {
  const base = locale === 'en' ? '/en' : '';
  const context = favoriteContext(item);
  const slug = slugs[normalizeKey(item.itemId)] || item.slug;
  if (slug) {
    const curated = new URL(`${base}/apps/${slug}/`, location.origin);
    curated.searchParams.set('region', context.region);
    curated.searchParams.set('device', context.device);
    curated.searchParams.set('from', 'favorites');
    return curated.href;
  }
  const detail = new URL(`${base}/app/`, location.origin);
  if (item.itemId) detail.searchParams.set('itemId', item.itemId);
  if (item.packageName) detail.searchParams.set('package', item.packageName);
  detail.searchParams.set('region', context.region);
  detail.searchParams.set('device', context.device);
  detail.searchParams.set('from', 'favorites');
  return detail.href;
}

function el(tag, className, text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function setStatus(text) {
  const status = $('favorites-status');
  if (!status) return;
  status.hidden = !text;
  status.textContent = text || '';
}

function enrichedFavorite(saved) {
  const context = favoriteContext(saved);
  const found = appsByContext.get(contextKey(context.region, context.device))
    ?.find(app => matchesItem(saved, app));
  return {
    ...saved,
    ...(found || {}),
    region: context.region,
    device: context.device,
    name: found?.name || saved.name,
  };
}

function needsSync(item) {
  return !item.device || !item.region || !item.publisher || !item.iconUrl || !(item.appVersion || item.versionCode);
}

function categoryMatches(item) {
  if (categoryFilter === 'all') return true;
  const aliases = (CATEGORY_ALIASES[categoryFilter] ?? []).map(alias => alias.toLowerCase());
  return genreList(item.genres).some(genre => {
    const value = genre.toLowerCase();
    return aliases.some(alias => value.includes(alias) || alias.includes(value));
  });
}

function priceMatches(item) {
  if (priceFilter === 'all') return true;
  const price = Number(item.price);
  const free = !Number.isFinite(price) || price === 0;
  return priceFilter === 'free' ? free : !free;
}

function textMatches(item) {
  if (!textFilter) return true;
  const haystack = [item.name, item.publisher, item.packageName]
    .map(value => String(value ?? '').toLowerCase());
  return haystack.some(value => value.includes(textFilter));
}

function sortFavorites(items) {
  if (sortMode === 'comprehensive') return [...items];
  const direction = sortMode === 'name' || sortMode === 'price' ? 1 : -1;
  const collator = new Intl.Collator(locale === 'zh-CN' ? 'zh-CN' : 'en', { numeric: true, sensitivity: 'base' });
  return [...items].sort((left, right) => {
    let leftValue;
    let rightValue;
    if (sortMode === 'name') {
      leftValue = String(left.name ?? '');
      rightValue = String(right.name ?? '');
    } else if (sortMode === 'rating') {
      leftValue = Number(left.score);
      rightValue = Number(right.score);
    } else if (sortMode === 'price') {
      leftValue = Number(left.price);
      rightValue = Number(right.price);
    } else {
      leftValue = Number(left.updatedAt);
      rightValue = Number(right.updatedAt);
    }
    const leftMissing = !Number.isFinite(leftValue) && typeof leftValue !== 'string';
    const rightMissing = !Number.isFinite(rightValue) && typeof rightValue !== 'string';
    if (leftMissing && rightMissing) return collator.compare(String(left.name ?? ''), String(right.name ?? ''));
    if (leftMissing || rightMissing) return leftMissing ? 1 : -1;
    const comparison = typeof leftValue === 'string'
      ? collator.compare(leftValue, rightValue)
      : leftValue - rightValue;
    if (comparison !== 0) return comparison * direction;
    return collator.compare(String(left.name ?? ''), String(right.name ?? ''));
  });
}

function renderEmpty(filtered = false) {
  const container = $('favorites-results');
  const empty = el('div', 'store-empty');
  empty.append(el('p', '', t(filtered ? 'filteredEmpty' : 'empty')));
  if (!filtered) {
    const browse = document.createElement('a');
    browse.href = `${locale === 'en' ? '/en' : ''}/all-apps/?region=${region}&device=${device}`;
    browse.textContent = t('browse');
    empty.append(browse);
  }
  container.append(empty);
}

function renderFilters() {
  if ($('favorites-region-filter')) $('favorites-region-filter').value = regionFilter;
  if ($('favorites-category')) $('favorites-category').value = categoryFilter;
  if ($('favorites-price')) $('favorites-price').value = priceFilter;
  if ($('favorites-sort')) $('favorites-sort').value = sortMode;
}

function renderRow(item, index) {
  const row = document.createElement('a');
  row.className = `store-row ${index % 2 ? 'store-row-alt' : 'store-row-base'}`;
  row.dataset.index = String(index);
  row.href = detailHref(item);

  const main = el('span', 'store-main');
  const art = el('span', 'store-art');
  const image = document.createElement('img');
  image.src = window.PicoStoreIcons?.url(item, item.region) || ICON_PLACEHOLDER;
  image.alt = '';
  image.dataset.picoIcon = item.itemId;
  image.dataset.picoPackage = item.packageName;
  image.dataset.picoRegion = item.region;
  const ownIcon = window.PicoStoreIcons?.iconLike(item.iconUrl) ? item.iconUrl : '';
  if (ownIcon) image.dataset.picoIconUrl = ownIcon;
  image.dataset.picoReady = image.getAttribute('src') === ICON_PLACEHOLDER ? 'false' : 'true';
  image.loading = index < ICON_BATCH ? 'eager' : 'lazy';
  image.decoding = 'async';
  image.addEventListener('error', () => {
    image.src = ICON_PLACEHOLDER;
    image.dataset.picoReady = 'false';
  }, { once: true });
  art.append(image);
  window.PicoStoreIcons?.fallback?.(image, item.coverUrl);

  const naming = el('span', 'store-naming');
  const name = el('strong', '', item.name || '—');
  name.title = item.name || '';
  const publisher = el('small', '', item.publisher || '—');
  if (item.publisher) publisher.title = item.publisher;
  naming.append(name, publisher);
  main.append(art, naming);

  const badge = el('span', 'store-region-cell');
  badge.append(el('span', `store-region-badge region-${item.region || region}`, regionLabel(item.region)));

  const versionText = versionLabel(item);
  const version = el('span', 'store-version', versionText);
  if (versionText !== '—') version.title = versionText;
  row.append(
    main,
    badge,
    version,
    el('span', 'store-category', genreList(item.genres).join(' · ') || '—'),
    el('span', 'store-rating', typeof item.score === 'number' && Number.isFinite(item.score) ? `★ ${item.score.toFixed(1)}` : '—'),
    el('span', 'store-price', priceLabel(item)),
    el('span', 'store-updated', item.updatedAt ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(item.updatedAt * 1000)) : '—'),
    el('span', 'store-arrow', '↗'),
  );
  return row;
}

async function render() {
  const container = $('favorites-results');
  const count = $('favorites-count');
  if (!container) return;
  container.replaceChildren();
  renderFilters();
  const all = favorites.map(enrichedFavorite);
  const visible = sortFavorites(all
    .filter(item => regionFilter === 'all' || item.region === regionFilter)
    .filter(categoryMatches)
    .filter(priceMatches)
    .filter(textMatches));
  if (count) count.textContent = String(visible.length);
  if (!favorites.length) {
    setStatus('');
    renderEmpty(false);
    return;
  }
  if (!visible.length) {
    setStatus('');
    renderEmpty(true);
    return;
  }

  const head = el('div', 'store-row store-row-head');
  for (const label of [t('app'), t('region'), t('version'), t('category'), t('rating'), t('price'), t('updated')]) {
    head.append(el('span', '', label));
  }
  head.append(el('span', '', ''));
  container.append(head);

  visible.forEach((item, index) => container.append(renderRow(item, index)));

  const byContext = new Map();
  for (const item of visible) {
    const context = favoriteContext(item);
    const key = contextKey(context.region, context.device);
    if (!byContext.has(key)) byContext.set(key, { ...context, items: [] });
    byContext.get(key).items.push(item);
  }
  for (const context of byContext.values()) {
    window.PicoStoreIcons?.upgrade(context.items, {
      region: context.region,
      device: context.device,
      batchSize: ICON_BATCH,
    });
  }
}

async function load(force = false) {
  const token = ++loadToken;
  if (!favorites.length) {
    loading = false;
    setStatus('');
    render();
    return;
  }
  if (!force && !favorites.some(needsSync)) {
    loading = false;
    setStatus('');
    render();
    return;
  }
  loading = true;
  setStatus(t('loading'));
  render();
  try {
    const lang = locale === 'zh-CN' ? 'zh' : 'en';
    const contexts = new Map();
    for (const favorite of favorites) {
      const context = favoriteContext(favorite);
      contexts.set(contextKey(context.region, context.device), context);
    }
    const fetchItems = async (context, language) => {
      const items = [];
      let pageTotal = 1;
      for (let pageNumber = 1; pageNumber <= Math.min(pageTotal, 10); pageNumber++) {
        const response = await fetch(`/api/apps?region=${context.region}&device=${context.device}&sort=updated&lang=${language}&page=${pageNumber}&pageSize=500`);
        if (!response.ok) throw new Error('apps unavailable');
        const payload = await response.json();
        if (Array.isArray(payload.items)) items.push(...payload.items);
        pageTotal = Math.max(1, Number(payload.pageTotal) || 1);
      }
      return items;
    };
    const loadContext = async context => {
      let items = await fetchItems(context, lang);
      if (lang === 'en') {
        try {
          const fallback = await fetchItems(context, 'zh');
          const seen = new Set(items.map(item => String(item.itemId || item.packageName || '')));
          for (const item of fallback) {
            const key = String(item.itemId || item.packageName || '');
            if (key && !seen.has(key)) {
              seen.add(key);
              items.push(item);
            }
          }
        } catch {
          // English catalog is enough for English-localized apps.
        }
      }
      return items;
    };
    const loaded = await Promise.all([...contexts.entries()].map(async ([key, context]) => [key, await loadContext(context)]));
    if (token !== loadToken) return;
    for (const [key, items] of loaded) appsByContext.set(key, items);
    setStatus('');
    render();
  } catch {
    if (token !== loadToken) return;
    setStatus(t('syncFailed'));
    render();
  } finally {
    if (token === loadToken) loading = false;
  }
}

$('favorites-search-form')?.addEventListener('submit', event => {
  event.preventDefault();
  textFilter = ($('favorites-search-word')?.value || '').trim().toLowerCase();
  render();
});

$('favorites-region-filter')?.addEventListener('change', event => {
  regionFilter = ['all', 'global', 'cn'].includes(event.target.value) ? event.target.value : 'all';
  render();
});

$('favorites-category')?.addEventListener('change', event => {
  categoryFilter = event.target.value || 'all';
  render();
});

$('favorites-price')?.addEventListener('change', event => {
  priceFilter = ['free', 'paid'].includes(event.target.value) ? event.target.value : 'all';
  render();
});

$('favorites-sort')?.addEventListener('change', event => {
  sortMode = ['updated', 'rating', 'price', 'name'].includes(event.target.value) ? event.target.value : 'comprehensive';
  render();
});

window.addEventListener('storage', event => {
  if (event.key === FAVORITES_KEY) refreshFavorites();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) refreshFavorites();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshFavorites();
});

renderFilters();
render();
if (favorites.length) load(true);
