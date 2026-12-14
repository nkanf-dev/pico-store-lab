import {
  filterSearchItems, makePublicItemRequest, makeSearchRequest, makeSectionRequest, parseOfficialJson,
  parsePublicItem, parseSearchResults, parseSectionPage, storeOptionsForRegion, validatePriceFilter,
} from '@nkanf-dev/pico-store-sdk/pico';
import catalog from '../../../contracts/v1/catalog.json' with { type: 'json' };
import {
  DeliveryError, apkMetadata, apkResponse, directRedirect, loginWithCode, loginWithMobile,
  resolveDownload, sendMobileVerificationCode, sendVerificationCode,
} from './delivery.js';
import {
  SESSION_COOKIE, clearRegionSession, consumeRateLimit, createSession, deleteSession, deriveSessionKey,
  parseCookies, pruneSessions, readSession, regionEntry, saveRegionSession, scopeHash,
  sessionCookie, clearedSessionCookie,
} from './session.js';
import { readReleaseState, recordReleaseFailure, recordReleaseSuccess } from './store.js';
import { recordMetric } from './metrics.js';
import { sanitizeCookies } from './cn-sso.js';

const ACCOUNT_WINDOW_SECONDS = 600;
const LIMITS = {
  sendCodePerEmail: 5, sendCodePerIp: 20,
  loginPerEmail: 10, loginPerIp: 30,
};

// The store region is chosen per request ("global" international store or "cn"
// mainland China store). Each region keeps its own PICO session.
function regionFrom(value) {
  if (value == null || value === '') return 'global';
  if (value === 'global' || value === 'cn') return value;
  throw new DeliveryError('invalid_region', 400);
}

const DEVICE_CODES = new Set(['B3110', 'A9210', 'A8A10', 'A8110', 'A7H10']);
const DEFAULT_DEVICE = 'A9210';

function deviceFrom(value, fallback = DEFAULT_DEVICE) {
  if (!value) return fallback;
  if (!DEVICE_CODES.has(value)) throw new DeliveryError('invalid_device', 400, { field: 'device' });
  return value;
}

function optionalDevice(value) {
  if (!value) return null;
  return deviceFrom(value);
}

// Search pages carry category, rating and update metadata inside each item's
// detail block. Keep those fields so the search filters can work client-side.
function enrichSearchItems(payload, parsed) {
  const details = new Map();
  for (const block of payload?.data?.search_list ?? []) {
    for (const raw of block?.items ?? []) {
      const itemId = String(raw?.item_id ?? '');
      if (!itemId) continue;
      const detail = raw?.detail && typeof raw.detail === 'object' ? raw.detail : {};
      const genres = String(detail.app_genres ?? raw?.genres ?? '').trim();
      const score = Number(raw?.score ?? detail.app_score ?? detail.score);
      const updatedAt = Number(detail.app_update_time ?? raw?.app_update_time ?? detail.update_time);
      const currency = String(raw?.currency ?? '').trim();
      const extra = {};
      if (genres) extra.genres = genres;
      if (Number.isFinite(score) && score > 0) extra.score = score;
      if (Number.isFinite(updatedAt) && updatedAt > 0) extra.updatedAt = updatedAt;
      if (currency) extra.currency = currency;
      if (Object.keys(extra).length) details.set(itemId, extra);
    }
  }
  return {
    ...parsed,
    items: parsed.items.map(item => {
      const extra = details.get(item.itemId);
      return extra ? { ...item, ...extra } : item;
    }),
  };
}

function storeOptions(region, language = null, device = null) {
  const options = storeOptionsForRegion(regionFrom(region));
  return {
    ...options,
    ...(language ? { language } : {}),
    ...(device ? { deviceName: device } : {}),
  };
}
const MAX_REQUEST_BODY_BYTES = 4 * 1024;

function languageFrom(value) {
  return value === 'en' ? 'en' : 'zh';
}

// Section IDs differ by storefront. Global's "see all" section is 51; the
// China store has separate game (96) and app (97) sections but no single all-
// apps section, so the list is the deduplicated union of both.
const APP_SECTIONS = { global: [51], cn: [96, 97] };
const APP_LIST_MAX_PAGES = 20;
const APP_LIST_PAGE_SIZE = 100;
const APP_LIST_CACHE_SECONDS = 300;
const appListMemoryCache = new Map();
const iconMemoryCache = new Map();
const ICON_CACHE_SECONDS = 600;

const CATEGORY_ALIASES = {
  sports: ['运动', 'Sports'], simulation: ['模拟', 'Simulation'], action: ['动作', 'Action'],
  shooter: ['射击', 'Shooting', 'Shooter'], adventure: ['冒险', 'Adventure'], puzzle: ['解谜', 'Puzzle'],
  casual: ['休闲', 'Casual'], relax: ['放松', 'Relaxation', 'Relax'], space: ['太空', 'Space'],
  explore: ['探索', 'Explore', 'Exploration'], role: ['角色', '角色扮演', 'Role', 'RPG'],
  play: ['扮演', '角色扮演', 'Role-playing', 'RPG'], strategy: ['策略', 'Strategy'],
  racing: ['竞速', 'Racing'], cartoon: ['卡通', 'Cartoon'], scifi: ['科幻', 'Sci-fi', 'Sci-Fi', 'Science Fiction'],
  horror: ['恐怖', 'Horror'], video: ['视频', 'Video'], music: ['音乐', 'Music'], social: ['社交', 'Social'],
  education: ['教育', 'Education'], news: ['新闻', 'News'],
};

function genresOf(item) {
  return String(item?.genres ?? '').split(/[,、·:：]/).map(part => part.trim()).filter(Boolean);
}

function matchesCategory(item, category) {
  if (!category || category === 'all') return true;
  const aliases = (CATEGORY_ALIASES[category] ?? []).map(alias => alias.toLowerCase());
  return genresOf(item).some(genre => {
    const value = genre.toLowerCase();
    return aliases.some(alias => value.includes(alias) || alias.includes(value));
  });
}

function matchesText(item, terms) {
  if (!terms.length) return true;
  const haystack = [item.name, item.publisher, item.genres].filter(Boolean).join(' ').toLocaleLowerCase();
  return terms.every(term => haystack.includes(term));
}

function matchesPrice(item, price) {
  if (!price || price === 'all') return true;
  const value = Number(item.price);
  const free = !Number.isFinite(value) || value === 0;
  return price === 'free' ? free : !free;
}

async function fetchSectionPageItems(sectionId, region, language, deviceName, fetchImpl = fetch) {
  const options = { ...storeOptions(region, language), deviceName };
  const items = [];
  for (let page = 1; page <= APP_LIST_MAX_PAGES; page++) {
    const spec = makeSectionRequest(sectionId, options, page, APP_LIST_PAGE_SIZE);
    let response;
    try {
      response = await fetchImpl(spec.url, { ...spec, signal: AbortSignal.timeout(20000) });
    } catch {
      throw new DeliveryError('upstream_unreachable', 502);
    }
    if (!response.ok) throw new DeliveryError('upstream_unreachable', 502, { upstreamStatus: response.status });
    let parsed;
    try {
      parsed = parseSectionPage(parseOfficialJson(await response.text()));
    } catch {
      throw new DeliveryError('upstream_invalid_response', 502);
    }
    items.push(...parsed.items);
    // Some storefront pages report has_more=true but then return an empty page.
    if (!parsed.hasMore || parsed.items.length === 0) break;
  }
  return items;
}

const SORT_DEFAULT_ORDER = {
  updated: 'desc',
  name: 'asc',
  rating: 'desc',
  price: 'asc',
  comprehensive: 'asc',
  version: 'desc',
  category: 'asc',
};

function defaultSortOrder(sort) {
  return SORT_DEFAULT_ORDER[sort] ?? 'desc';
}

function versionDisplayLabel(item) {
  if (item.appVersion) return String(item.appVersion).trim();
  const code = Number(item.versionCode);
  return Number.isSafeInteger(code) && code > 0 && code < 1000000 ? `v${code}` : '';
}

function sortAppList(items, sort, region, order = defaultSortOrder(sort)) {
  const dir = order === 'asc' ? 1 : -1;
  const locale = region === 'cn' ? 'zh-CN' : 'en';
  const textCollator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const byUpdated = (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
  const byName = (a, b) => a.name.localeCompare(b.name, locale);
  const compareNullable = (left, right, cmp, fallback) => {
    const leftMissing = left == null || left === '';
    const rightMissing = right == null || right === '';
    if (leftMissing && rightMissing) return fallback();
    if (leftMissing || rightMissing) return leftMissing ? 1 : -1;
    const result = cmp(left, right);
    return result !== 0 ? result * dir : fallback();
  };
  // PICO's section order is the closest thing to its "comprehensive" ranking;
  // keep the upstream position instead of inventing a score of our own.
  if (sort === 'comprehensive') {
    return items.sort((a, b) => compareNullable(
      a.officialRank ?? null, b.officialRank ?? null,
      (x, y) => x - y,
      () => byUpdated(a, b) || byName(a, b),
    ));
  }
  if (sort === 'name') return items.sort((a, b) => (byName(a, b) * dir) || byUpdated(a, b));
  if (sort === 'rating') {
    return items.sort((a, b) => compareNullable(
      typeof a.score === 'number' && Number.isFinite(a.score) ? a.score : null,
      typeof b.score === 'number' && Number.isFinite(b.score) ? b.score : null,
      (x, y) => x - y,
      () => byUpdated(a, b) || byName(a, b),
    ));
  }
  if (sort === 'price') {
    return items.sort((a, b) => compareNullable(
      String(a.price ?? '').trim() !== '' && Number.isFinite(Number(a.price)) ? Number(a.price) : null,
      String(b.price ?? '').trim() !== '' && Number.isFinite(Number(b.price)) ? Number(b.price) : null,
      (x, y) => x - y,
      () => byName(a, b),
    ));
  }
  if (sort === 'version') {
    return items.sort((a, b) => compareNullable(
      versionDisplayLabel(a), versionDisplayLabel(b),
      (x, y) => textCollator.compare(x, y),
      () => byUpdated(a, b) || byName(a, b),
    ));
  }
  if (sort === 'category') {
    return items.sort((a, b) => compareNullable(
      genresOf(a).join(' · '), genresOf(b).join(' · '),
      (x, y) => textCollator.compare(x, y),
      () => byName(a, b),
    ));
  }
  return items.sort((a, b) => compareNullable(
    typeof a.updatedAt === 'number' && Number.isFinite(a.updatedAt) ? a.updatedAt : null,
    typeof b.updatedAt === 'number' && Number.isFinite(b.updatedAt) ? b.updatedAt : null,
    (x, y) => x - y,
    () => byName(a, b),
  ));
}

async function loadAllApps(region, language = 'zh', device = DEFAULT_DEVICE, fetchImpl = fetch) {
  const cache = typeof globalThis.caches !== 'undefined' ? globalThis.caches?.default : null;
  const cacheKey = new Request(`https://pico-store-lab.invalid/api/apps/${region}/${language}/${device}`);
  const memoryKey = `${region}/${language}/${device}`;
  const memory = appListMemoryCache.get(memoryKey);
  if (memory && Date.now() - memory.at < APP_LIST_CACHE_SECONDS * 1000) return memory.payload;
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      try {
        const payload = await hit.json();
        appListMemoryCache.set(memoryKey, { at: Date.now(), payload });
        return payload;
      } catch { /* fall through to a fresh read */ }
    }
  }
  const sections = APP_SECTIONS[region] ?? APP_SECTIONS.global;
  const lists = await Promise.all(sections.map(id => fetchSectionPageItems(id, region, language, device, fetchImpl)));
  const seen = new Set();
  const items = [];
  let officialRank = 0;
  for (const item of lists.flat()) {
    if (seen.has(item.itemId)) continue;
    seen.add(item.itemId);
    items.push({ ...item, officialRank: officialRank++ });
  }
  if (!items.length) throw new DeliveryError('apps_unavailable', 502);
  sortAppList(items, 'updated', region);
  const payload = { region, device, total: items.length, refreshedAt: new Date().toISOString(), items };
  appListMemoryCache.set(memoryKey, { at: Date.now(), payload });
  if (cache) {
    await cache.put(cacheKey, Response.json(payload, {
      headers: { 'Cache-Control': `public, max-age=${APP_LIST_CACHE_SECONDS}` },
    }));
  }
  return payload;
}

export async function checkForRelease(env, fetchImpl = fetch, now = () => new Date(), target = catalog[0]) {
  if (!env.DB) throw new Error('D1 DB binding is required for release tracking');
  const startedAt = now().toISOString();
  let product;
  try {
    const request = makePublicItemRequest({}, target);
    const response = await fetchImpl(request.url, { ...request, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('PICO public item HTTP error');
    product = parsePublicItem(parseOfficialJson(await response.text()), target);
  } catch {
    await recordReleaseFailure(env.DB, startedAt, now().toISOString(), target.itemId);
    return { ok: false, state: await readReleaseState(env.DB, target.itemId) };
  }
  await recordReleaseSuccess(env.DB, product, now().toISOString());
  return { ok: true, state: await readReleaseState(env.DB, target.itemId) };
}

function apiResponse(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...headers,
    },
  });
}

function fail(error) {
  if (error instanceof DeliveryError) return apiResponse({ error: error.code, ...error.details }, error.status);
  return apiResponse({ error: 'internal_error' }, 500);
}

// Browsers always send `Origin` on cross-origin-capable requests; a mismatching
// value is cross-site request forgery, and a missing value can only come from a
// non-browser client that has nothing to forge.
function originRejected(request, url) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  return origin !== `${url.protocol}//${url.host}`;
}

async function readBody(request) {
  const text = await request.text();
  if (text.length > MAX_REQUEST_BODY_BYTES) throw new DeliveryError('invalid_body', 413);
  try {
    const parsed = JSON.parse(text || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    throw new DeliveryError('invalid_body', 400);
  }
}

function requireStorage(env) {
  if (!env.DB) throw new DeliveryError('storage_not_configured', 503);
  return env.DB;
}

async function requireSession(request, env) {
  const db = requireStorage(env);
  let key;
  try {
    key = await deriveSessionKey(env.SESSION_SECRET);
  } catch {
    throw new DeliveryError('session_secret_missing', 503);
  }
  const session = await readSession(db, key, request.headers.get('cookie'));
  if (!session) throw new DeliveryError('not_authenticated', 401);
  return session;
}

async function requireRegionAuth(request, env, region) {
  const session = await requireSession(request, env);
  const entry = regionEntry(session, region);
  if (!entry) throw new DeliveryError('not_authenticated', 401);
  return entry;
}

// Any exact PICO item can be requested, not just the catalogued ones: the
// package name identifies the app, and PICO itself rejects a mismatched pair.
function downloadTarget(url) {
  const itemId = (url.searchParams.get('itemId') ?? '').trim();
  if (!/^[0-9]{1,20}$/.test(itemId)) throw new DeliveryError('invalid_item_id', 400);
  const requested = (url.searchParams.get('package') ?? url.searchParams.get('packageName') ?? '').trim();
  const known = catalog.find(item => item.itemId === itemId);
  const packageName = requested || known?.packageName || '';
  if (!/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(packageName)) throw new DeliveryError('invalid_package', 400);
  return { itemId, packageName, name: known?.name };
}

function clientScope(request) {
  const address = request.headers.get('cf-connecting-ip')
    ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  return scopeHash('ip', address);
}

function relativeUrl(url, pathname) {
  const copy = new URL(url);
  copy.pathname = pathname;
  return copy;
}

function validateMobile(body) {
  const countryCode = typeof body.countryCode === 'string' ? body.countryCode.trim() : '86';
  const mobile = typeof body.mobile === 'string' ? body.mobile.trim() : '';
  if (!/^[1-9][0-9]{0,2}$/.test(countryCode)) throw new DeliveryError('invalid_country_code', 400);
  if (!/^[0-9]{5,14}$/.test(mobile) || (countryCode + mobile).length > 15) {
    throw new DeliveryError('invalid_mobile', 400);
  }
  if (countryCode === '86' && !/^1[3-9][0-9]{9}$/.test(mobile)) {
    throw new DeliveryError('invalid_mobile', 400);
  }
  return { countryCode, mobile };
}

async function rateLimit(db, pairs) {
  for (const [scope, limit] of pairs) {
    if (!(await consumeRateLimit(db, scope, limit, ACCOUNT_WINDOW_SECONDS)).allowed) {
      throw new DeliveryError('rate_limited', 429);
    }
  }
}

// Store a fresh sign-in under the visitor's existing cookie when present, so a
// browser can hold both the international and the China session at once.
async function persistLogin(db, key, request, url, region, label, auth) {
  const existingToken = parseCookies(request.headers.get('cookie'))[SESSION_COOKIE];
  if (existingToken) {
    const saved = await saveRegionSession(db, key, { token: existingToken, region, label, auth });
    if (saved) return { expiresAt: saved.expiresAt, setCookie: null };
  }
  const { token, expiresAt } = await createSession(db, key, { region, label, auth });
  return { expiresAt, setCookie: sessionCookie(url, token) };
}

async function sessionKey(env) {
  try {
    return await deriveSessionKey(env.SESSION_SECRET);
  } catch {
    throw new DeliveryError('session_secret_missing', 503);
  }
}

async function handleAccount(request, env, url) {
  if (request.method !== 'POST') throw new DeliveryError('method_not_allowed', 405);
  if (originRejected(request, url)) throw new DeliveryError('origin_rejected', 403);
  const db = requireStorage(env);
  const body = await readBody(request);

  if (url.pathname === '/api/account/logout') {
    const token = parseCookies(request.headers.get('cookie'))[SESSION_COOKIE];
    const region = body.region ? regionFrom(body.region) : null;
    if (token) {
      if (region) {
        const key = await sessionKey(env);
        await clearRegionSession(db, key, token, region);
      } else {
        await deleteSession(db, token);
      }
    }
    const headers = region ? {} : { 'Set-Cookie': clearedSessionCookie(url) };
    return apiResponse({ authenticated: false, region: region ?? undefined }, 200, headers);
  }

  const ipScope = await clientScope(request);

  // ---- China region: mobile + SMS -------------------------------------
  if (url.pathname === '/api/account/cn/send-code' || url.pathname === '/api/account/cn/login') {
    const { countryCode, mobile } = validateMobile(body);
    const mobileScope = await scopeHash('mobile', `${countryCode}${mobile}`);
    const options = { countryCode, storeOptions: storeOptions('cn') };
    await pruneSessions(db);
    if (url.pathname === '/api/account/cn/send-code') {
      await rateLimit(db, [[mobileScope, LIMITS.sendCodePerEmail], [ipScope, LIMITS.sendCodePerIp]]);
      let sent;
      try {
        sent = await sendMobileVerificationCode(mobile, options);
      } catch (error) {
        if (error instanceof DeliveryError) throw error;
        throw new DeliveryError('account_unavailable', 502);
      }
      // The ticket is a one-time continuation token tied to this mobile number;
      // it is not a session and cannot be used without the SMS code. The
      // short-lived SSO cookies from the send request are not credentials
      // either, but the official flow presents them again on quick_login.
      return apiResponse({
        sent: true,
        region: 'cn',
        mobileTicket: sent.mobileTicket,
        ssoCookies: sent.cookies ?? {},
      });
    }
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^[0-9]{6}$/.test(code)) throw new DeliveryError('invalid_code', 400);
    const mobileTicket = typeof body.mobileTicket === 'string' ? body.mobileTicket : '';
    if (!/^mobile_ticket_[A-Za-z0-9]+$/.test(mobileTicket)) throw new DeliveryError('code_expired', 400);
    const ssoCookies = sanitizeCookies(body.ssoCookies);
    const key = await sessionKey(env);
    await rateLimit(db, [[mobileScope, LIMITS.loginPerEmail], [ipScope, LIMITS.loginPerIp]]);
    let auth;
    try {
      auth = await loginWithMobile(mobile, code, { ...options, mobileTicket, cookies: ssoCookies });
    } catch (error) {
      if (error instanceof DeliveryError) throw error;
      throw new DeliveryError('account_rejected', 401);
    }
    const label = `+${countryCode} ${mobile}`;
    const { expiresAt, setCookie } = await persistLogin(db, key, request, url, 'cn', label, auth);
    await pruneSessions(db);
    const headers = setCookie ? { 'Set-Cookie': setCookie } : {};
    return apiResponse({ authenticated: true, region: 'cn', mobile: label, expiresAt }, 200, headers);
  }

  // ---- Global region: email code --------------------------------------
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) throw new DeliveryError('invalid_email', 400);
  const emailScope = await scopeHash('email', email.toLowerCase());

  if (url.pathname === '/api/account/send-code') {
    await rateLimit(db, [[emailScope, LIMITS.sendCodePerEmail], [ipScope, LIMITS.sendCodePerIp]]);
    await pruneSessions(db);
    try {
      await sendVerificationCode(email, storeOptions('global'));
    } catch (error) {
      if (error instanceof DeliveryError) throw error;
      throw new DeliveryError('account_unavailable', 502);
    }
    return apiResponse({ sent: true, region: 'global' });
  }

  if (url.pathname === '/api/account/login') {
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^[A-Za-z0-9]{4,8}$/.test(code)) throw new DeliveryError('invalid_code', 400);
    const key = await sessionKey(env);
    await rateLimit(db, [[emailScope, LIMITS.loginPerEmail], [ipScope, LIMITS.loginPerIp]]);
    let auth;
    try {
      auth = await loginWithCode(email, code, storeOptions('global'));
    } catch (error) {
      if (error instanceof DeliveryError && error.code !== 'account_rejected') throw error;
      throw new DeliveryError('account_rejected', 401);
    }
    const { expiresAt, setCookie } = await persistLogin(db, key, request, url, 'global', email, auth);
    await pruneSessions(db);
    const headers = setCookie ? { 'Set-Cookie': setCookie } : {};
    return apiResponse({ authenticated: true, region: 'global', email, expiresAt }, 200, headers);
  }

  throw new DeliveryError('not_found', 404);
}

async function handleSession(request, env) {
  if (request.method !== 'GET') throw new DeliveryError('method_not_allowed', 405);
  try {
    const session = await requireSession(request, env);
    const regions = {};
    for (const region of ['global', 'cn']) {
      const entry = regionEntry(session, region);
      regions[region] = entry ? { authenticated: true, label: entry.label ?? '' } : { authenticated: false };
    }
    const authenticated = Boolean(regions.global.authenticated || regions.cn.authenticated);
    return apiResponse({ authenticated, email: session.email, regions, expiresAt: session.expiresAt });
  } catch (error) {
    if (error instanceof DeliveryError && error.code === 'not_authenticated') {
      return apiResponse({
        authenticated: false,
        regions: { global: { authenticated: false }, cn: { authenticated: false } },
      });
    }
    throw error;
  }
}

async function handleDownload(request, env, url) {
  if (url.pathname === '/api/download/acquire') {
    if (request.method !== 'POST') throw new DeliveryError('method_not_allowed', 405);
    // Unlike the read-only GET routes, this creates an order on the PICO account.
    if (request.headers.get('origin') !== url.origin) throw new DeliveryError('origin_rejected', 403);
    const body = await readBody(request);
    const region = regionFrom(body.region);
    const device = optionalDevice(typeof body.device === 'string' ? body.device : '');
    const entry = await requireRegionAuth(request, env, region);
    const targetUrl = new URL('/api/download', url);
    if (typeof body.itemId === 'string') targetUrl.searchParams.set('itemId', body.itemId);
    if (typeof body.packageName === 'string') targetUrl.searchParams.set('package', body.packageName);
    targetUrl.searchParams.set('region', region);
    if (device) targetUrl.searchParams.set('device', device);
    const target = downloadTarget(targetUrl);
    const resolved = await resolveDownload(target, entry.auth, { acquire: true, storeOptions: storeOptions(region, null, device) });
    return apiResponse(apkMetadata(resolved, targetUrl));
  }
  if (request.method !== 'GET') throw new DeliveryError('method_not_allowed', 405);
  if (!env.DB) throw new DeliveryError('storage_not_configured', 503);
  const region = regionFrom(url.searchParams.get('region'));
  const device = optionalDevice(url.searchParams.get('device'));
  const target = downloadTarget(url);
  const entry = await requireRegionAuth(request, env, region);
  let resolved = await resolveDownload(target, entry.auth, { storeOptions: storeOptions(region, null, device) });
  if (url.pathname === '/api/download/info') {
    return apiResponse(apkMetadata(resolved, relativeUrl(url, '/api/download')));
  }
  if (url.pathname === '/api/download/diagnostics') {
    const events = [];
    // Header/range probe only. Never buffer an APK or include its private URL.
    const probe = new Request(request.url, { headers: { Range: 'bytes=0-0' } });
    try {
      const response = await apkResponse(resolved.info, resolved.fileName, probe, fetch, event => events.push(event));
      await response.body?.cancel();
      return apiResponse({ events, response: { httpStatus: response.status,
        contentLength: response.headers.get('content-length'), contentRange: response.headers.get('content-range'),
        metadataNotice: response.headers.get('x-apk-metadata-notice') } });
    } catch (error) {
      if (!(error instanceof DeliveryError)) throw error;
      return apiResponse({ events, error: error.code, ...error.details }, error.status);
    }
  }
  if (url.searchParams.get('direct') === '1') return directRedirect(resolved.info);
  try {
    return await apkResponse(resolved.info, resolved.fileName, request);
  } catch (error) {
    if (!(error instanceof DeliveryError) || error.code !== 'apk_unavailable') throw error;
    // A signed CDN link can expire during a rollout. Re-read entitlement and
    // metadata before trying again; never turn an ownership rejection into a download.
    try {
      resolved = await resolveDownload(target, entry.auth, { storeOptions: storeOptions(region, null, device) });
      return await apkResponse(resolved.info, resolved.fileName, request);
    } catch (retryError) {
      if (!(retryError instanceof DeliveryError) || retryError.status < 500) throw retryError;
      // The visitor's network may reach PICO when the Worker cannot. Preserve
      // the already-authorized original download as the final alternate route.
      const response = directRedirect(resolved.info);
      response.headers.set('X-Apk-Recovery', 'direct_download');
      return response;
    }
  }
}

export default {
  async scheduled(_controller, env) {
    for (const target of catalog) await checkForRelease(env, fetch, () => new Date(), target);
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/metrics') return recordMetric(request, env);
    if (!url.pathname.startsWith('/api/') && ['GET', 'HEAD'].includes(request.method)) {
      const language = url.searchParams.get('lang');
      if (language === 'en' || language === 'zh-CN') {
        const path = url.pathname.replace(/^\/en(?=\/|$)/, '') || '/';
        url.pathname = `${language === 'en' ? '/en' : ''}${path}`;
        url.searchParams.delete('lang');
        return Response.redirect(url.href, 301);
      }
    }
    if (url.pathname === '/api/account/session') {
      try {
        return await handleSession(request, env);
      } catch (error) {
        return fail(error);
      }
    }
    // Official-window China sign-in launches a local browser and is therefore
    // available only on the Node dev server; the hosted site cannot do it.
    if (['/api/local/browser-login/start', '/api/local/browser-login/status'].includes(url.pathname)) {
      return apiResponse({ error: 'browser_login_local_only' }, 501);
    }
    if (url.pathname.startsWith('/api/account/')) {
      try {
        return await handleAccount(request, env, url);
      } catch (error) {
        return fail(error);
      }
    }
    if (['/api/download', '/api/download/info', '/api/download/acquire', '/api/download/diagnostics'].includes(url.pathname)) {
      try {
        return await handleDownload(request, env, url);
      } catch (error) {
        return fail(error);
      }
    }
    if (url.pathname === '/api/search') {
      if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      const word = url.searchParams.get('q')?.trim() ?? '';
      if (!word || word.length > 100) return Response.json({ error: 'invalid_search_query' }, { status: 400 });
      const region = regionFrom(url.searchParams.get('region'));
      const priceParam = url.searchParams.get('price');
      let priceFilter = null;
      if (priceParam !== null && priceParam !== '' && priceParam !== 'all') {
        try {
          priceFilter = validatePriceFilter(priceParam);
        } catch {
          return Response.json({ error: 'invalid_price_filter' }, { status: 400 });
        }
      }
      let device = null;
      if (url.searchParams.get('device')) {
        try {
          device = deviceFrom(url.searchParams.get('device'));
        } catch (error) {
          return fail(error);
        }
      }
      try {
        const base = storeOptions(region, languageFrom(url.searchParams.get('lang')), device);
        const spec = makeSearchRequest(word, base);
        const upstream = await fetch(spec.url, { ...spec, signal: AbortSignal.timeout(15000) });
        if (!upstream.ok) throw new Error('upstream search unavailable');
        const raw = parseOfficialJson(await upstream.text());
        const parsed = enrichSearchItems(raw, parseSearchResults(raw));
        const result = priceFilter ? { ...parsed, items: filterSearchItems(parsed.items, priceFilter) } : parsed;
        return Response.json(result, {
          headers: { 'Cache-Control': 'public, max-age=60' },
        });
      } catch {
        return Response.json({ error: 'search_unavailable' }, { status: 502 });
      }
    }
    if (url.pathname === '/api/icons') {
      if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      const region = regionFrom(url.searchParams.get('region'));
      const language = languageFrom(url.searchParams.get('lang'));
      let device;
      try {
        device = optionalDevice(url.searchParams.get('device'));
      } catch (error) {
        return fail(error);
      }
      const requested = (url.searchParams.get('items') ?? '').split(',')
        .map(entry => entry.split(':'))
        .filter(([itemId, packageName]) => /^[0-9]{1,20}$/.test(itemId ?? '') &&
          /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(packageName ?? ''))
        .slice(0, 50);
      if (!requested.length) return Response.json({ icons: {} });
      const options = storeOptions(region, language, device);
      const icons = {};
      await Promise.all(requested.map(async ([itemId, packageName]) => {
        const key = `${region}|${itemId}`;
        const cached = iconMemoryCache.get(key);
        if (cached && Date.now() - cached.at < ICON_CACHE_SECONDS * 1000) {
          if (cached.url) icons[itemId] = cached.url;
          return;
        }
        try {
          const spec = makePublicItemRequest(options, { itemId, packageName });
          const upstream = await fetch(spec.url, { ...spec, signal: AbortSignal.timeout(3000) });
          if (!upstream.ok) return;
          const item = parsePublicItem(parseOfficialJson(await upstream.text()), { itemId, packageName }, options);
          const iconUrl = item.iconUrl ?? null;
          iconMemoryCache.set(key, { at: Date.now(), url: iconUrl });
          if (iconUrl) icons[itemId] = iconUrl;
        } catch { /* Skip an item whose detail lookup failed. */ }
      }));
      return Response.json({ icons }, { headers: { 'Cache-Control': 'public, max-age=600' } });
    }
    if (url.pathname === '/api/item') {
      if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      const region = regionFrom(url.searchParams.get('region'));
      const target = { itemId: url.searchParams.get('itemId') ?? '', packageName: url.searchParams.get('package') ?? '' };
      const language = languageFrom(url.searchParams.get('lang'));
      let device;
      try {
        device = optionalDevice(url.searchParams.get('device'));
      } catch (error) {
        return fail(error);
      }
      const options = storeOptions(region, language, device);
      try {
        const spec = makePublicItemRequest(options, target);
        const upstream = await fetch(spec.url, { ...spec, signal: AbortSignal.timeout(15000) });
        if (!upstream.ok) throw new Error('upstream item unavailable');
        return Response.json(parsePublicItem(parseOfficialJson(await upstream.text()), target, options), {
          headers: { 'Cache-Control': 'public, max-age=60' },
        });
      } catch {
        return Response.json({ error: 'item_unavailable' }, { status: 502 });
      }
    }
    if (url.pathname === '/api/apps') {
      if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      const region = regionFrom(url.searchParams.get('region'));
      const language = languageFrom(url.searchParams.get('lang'));
      const sort = url.searchParams.get('sort') ?? 'updated';
      if (!Object.hasOwn(SORT_DEFAULT_ORDER, sort)) {
        return Response.json({ error: 'invalid_sort' }, { status: 400 });
      }
      const orderParam = url.searchParams.get('order');
      if (orderParam !== null && orderParam !== '' && !['asc', 'desc'].includes(orderParam)) {
        return Response.json({ error: 'invalid_sort_order' }, { status: 400 });
      }
      const order = orderParam || defaultSortOrder(sort);
      let device;
      try {
        device = deviceFrom(url.searchParams.get('device'));
      } catch (error) {
        return fail(error);
      }
      const pageParam = url.searchParams.get('page');
      const pageSizeParam = url.searchParams.get('pageSize');
      const paginate = pageParam !== null || pageSizeParam !== null;
      const page = Math.max(1, Number.parseInt(pageParam ?? '1', 10) || 1);
      const pageSize = Math.min(500, Math.max(1, Number.parseInt(pageSizeParam ?? '20', 10) || 20));
      const category = url.searchParams.get('category') ?? 'all';
      if (category !== 'all' && !CATEGORY_ALIASES[category]) {
        return Response.json({ error: 'invalid_category' }, { status: 400 });
      }
      const price = url.searchParams.get('price') ?? 'all';
      if (!['all', 'free', 'paid'].includes(price)) {
        return Response.json({ error: 'invalid_price_filter' }, { status: 400 });
      }
      const q = url.searchParams.get('q')?.trim() ?? '';
      if (q.length > 100) return Response.json({ error: 'invalid_search_query' }, { status: 400 });
      try {
        const result = await loadAllApps(region, language, device);
        let items = [...result.items];
        if (q) {
          const terms = q.toLocaleLowerCase().split(/\s+/).filter(Boolean);
          let matches = items.filter(item => matchesText(item, terms));
          if (!matches.length) {
            // Keep the all-apps search capable of surfacing store results that
            // are not part of the aggregated catalog.
            const base = storeOptions(region, language, device);
            const spec = makeSearchRequest(q, base);
            const upstream = await fetch(spec.url, { ...spec, signal: AbortSignal.timeout(15000) });
            if (upstream.ok) {
              const raw = parseOfficialJson(await upstream.text());
              const parsed = enrichSearchItems(raw, parseSearchResults(raw));
              matches = (parsed.items ?? []).filter(item => matchesText(item, terms));
            }
          }
          items = matches;
        }
        items = items.filter(item => matchesCategory(item, category)).filter(item => matchesPrice(item, price));
        const sorted = sortAppList(items, sort, region, order);
        const total = sorted.length;
        const pageTotal = paginate ? Math.max(1, Math.ceil(total / pageSize)) : 1;
        const pageItems = paginate ? sorted.slice((page - 1) * pageSize, page * pageSize) : sorted;
        return Response.json({
          ...result, sort, order, total, page: paginate ? page : 1,
          pageSize: paginate ? pageSize : total, pageTotal, items: pageItems,
        }, {
          headers: { 'Cache-Control': `public, max-age=${APP_LIST_CACHE_SECONDS}` },
        });
      } catch (error) {
        return fail(error instanceof DeliveryError ? error
          : new DeliveryError('apps_unavailable', 502));
      }
    }
    if (url.pathname === '/api/releases' || url.pathname === '/api/catalog') {
      if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      if (!env.DB) return Response.json({ error: 'release_database_not_configured' }, { status: 503 });
      try {
        const selected = catalog.find(item => item.itemId === url.searchParams.get('itemId')) ?? catalog[0];
        const state = url.pathname === '/api/catalog'
          ? await Promise.all(catalog.map(async item => ({ ...item, state: await readReleaseState(env.DB, item.itemId) })))
          : await readReleaseState(env.DB, selected.itemId);
        return Response.json(state ?? { stale: true, releases: [], latestVersionCode: null }, {
          headers: { 'Cache-Control': 'no-store' },
        });
      } catch {
        return Response.json({ error: 'release_database_unavailable' }, { status: 503 });
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Not Found', { status: 404 });
  },
};
