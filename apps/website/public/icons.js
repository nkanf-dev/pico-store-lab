(() => {
  const cache = new Map();
  const fallbackTimers = new WeakMap();
  const PLACEHOLDER = '/icon-placeholder.svg';

  function regionFrom(options) {
    if (options?.region === 'cn' || options?.region === 'global') return options.region;
    const value = new URLSearchParams(location.search).get('region');
    if (value === 'cn' || value === 'global') return value;
    return localStorage.getItem('pico-store-region') === 'cn' ? 'cn' : 'global';
  }

  function deviceFrom(options) {
    return options?.device || new URLSearchParams(location.search).get('device') ||
      localStorage.getItem('pico-store-device') || 'A9210';
  }

  function key(itemId, regionValue = regionFrom()) {
    return `${regionValue}|${itemId}`;
  }

  // A square URL is only an icon when it lives under /icon/ or /app_icon/.
  // /cover_art/square/ is marketing art and must never fill an icon slot.
  function iconLike(value) {
    if (typeof value !== 'string' || !value) return false;
    try {
      const url = new URL(value, location.origin);
      const path = url.pathname.toLowerCase();
      return !path.includes('/cover_art/') && (path.includes('/icon/') || path.includes('/app_icon/'));
    } catch { return false; }
  }

  function apply(itemId, url) {
    if (!iconLike(url)) return;
    for (const image of document.querySelectorAll(`img[data-pico-icon="${CSS.escape(String(itemId))}"]`)) {
      const timer = fallbackTimers.get(image);
      if (timer) clearTimeout(timer);
      fallbackTimers.delete(image);
      if (image.src !== url) image.src = url;
      image.dataset.picoReady = 'true';
      image.hidden = false;
      image.closest('.store-art, .search-card-art, .card-art')?.querySelector('.store-art-fallback, .icon-fallback')?.setAttribute('hidden', '');
    }
  }

  // After a short grace period, show the square cover as a readable fallback.
  // The real icon still replaces it whenever the batch lookup finishes.
  function fallback(image, url, delay = 600) {
    if (!image || !url) return;
    let safeUrl;
    try {
      const parsed = new URL(url, location.origin);
      if (!['http:', 'https:'].includes(parsed.protocol)) return;
      safeUrl = parsed.href;
    } catch { return; }
    if (iconLike(safeUrl)) {
      if (image.src !== safeUrl) image.src = safeUrl;
      image.dataset.picoReady = 'true';
      return;
    }
    const existing = fallbackTimers.get(image);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      fallbackTimers.delete(image);
      if (!image.isConnected || image.dataset.picoReady === 'true') return;
      if (image.src !== safeUrl) image.src = safeUrl;
      image.dataset.picoFallback = 'true';
    }, delay);
    fallbackTimers.set(image, timer);
  }

  async function request(entries, regionValue, deviceValue) {
    const items = entries.map(([itemId, packageName]) => `${itemId}:${packageName}`).join(',');
    const query = new URLSearchParams({ region: regionValue, device: deviceValue, items });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(`/api/icons?${query}`, { signal: controller.signal });
      if (!response.ok) return {};
      const payload = await response.json();
      return payload.icons && typeof payload.icons === 'object' ? payload.icons : {};
    } catch {
      return {};
    } finally {
      clearTimeout(timer);
    }
  }

  // Resolve icons in small batches and paint each batch as soon as it arrives.
  // Callers render rows immediately with the P/ placeholder, so a slow upstream
  // detail lookup never blocks the list or flashes square cover art.
  async function resolve(items, options = {}) {
    const regionValue = regionFrom(options);
    const deviceValue = deviceFrom(options);
    const pending = new Map();
    for (const item of items || []) {
      if (!item?.itemId || !item.packageName) continue;
      const cached = cache.get(key(item.itemId, regionValue));
      if (cached) {
        apply(item.itemId, cached);
        continue;
      }
      if (iconLike(item.iconUrl)) {
        apply(item.itemId, item.iconUrl);
        continue;
      }
      pending.set(String(item.itemId), item.packageName);
    }
    const entries = [...pending.entries()];
    const batchSize = options.batchSize || 20;
    for (let index = 0; index < entries.length; index += batchSize) {
      const chunk = entries.slice(index, index + batchSize);
      const icons = await request(chunk, regionValue, deviceValue);
      for (const [itemId, url] of Object.entries(icons)) {
        if (!iconLike(url)) continue;
        cache.set(key(itemId, regionValue), url);
        apply(itemId, url);
      }
    }
    return cache;
  }

  window.PicoStoreIcons = {
    placeholder: PLACEHOLDER,
    iconLike,
    fallback,
    url(item, regionValue) {
      const cached = cache.get(key(item?.itemId, regionValue));
      if (cached) return cached;
      return iconLike(item?.iconUrl) ? item.iconUrl : '';
    },
    resolve,
    upgrade: (items, options) => { resolve(items, options); },
    async scan() {
      const images = [...document.querySelectorAll('img[data-pico-icon][data-pico-package]')];
      if (!images.length) return;
      const groups = new Map();
      for (const image of images) {
        const regionValue = image.dataset.picoRegion === 'cn' || image.dataset.picoRegion === 'global'
          ? image.dataset.picoRegion
          : regionFrom();
        if (image.dataset.picoCover) fallback(image, image.dataset.picoCover);
        if (!groups.has(regionValue)) groups.set(regionValue, []);
        groups.get(regionValue).push({
          itemId: image.dataset.picoIcon,
          packageName: image.dataset.picoPackage,
          iconUrl: image.dataset.picoIconUrl || image.getAttribute('src') || '',
        });
      }
      await Promise.all([...groups.entries()].map(([regionValue, items]) => resolve(items, { region: regionValue })));
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(() => window.PicoStoreIcons.scan(), 0), { once: true });
  } else {
    setTimeout(() => window.PicoStoreIcons.scan(), 0);
  }
})();
