import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PICO_ITEM_ID } from '@nkanf-dev/pico-store-sdk/pico';
import { apkResponse } from '../src/delivery.js';
import { loginWithCnSso } from '../src/cn-sso.js';
import { openLocalD1 } from '../src/local-db.js';
import {
  clearRegionSession, createSession, deriveSessionKey, readSession, saveRegionSession,
} from '../src/session.js';
import worker, { checkForRelease } from '../src/worker.js';
import { readReleaseState, recordReleaseFailure, recordReleaseSuccess } from '../src/store.js';

const product = {
  itemId: PICO_ITEM_ID, packageName: 'com.vrchat.android', name: 'VRChat',
  price: '0', officialUrl: 'https://store-global.picoxr.com/jp/detail/1/7288745304105664518',
  versionCode: 972240,
};

const SESSION_SECRET = 'test-session-secret-with-enough-length';
const APK_BYTES = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x50, 0x4b, 0x01, 0x02]);
const APK_MD5 = createHash('md5').update(APK_BYTES).digest('hex');
const SECOND_ITEM_ID = '7270207384512020485';

function testEnv(extra = {}) {
  return { DB: openLocalD1(), SESSION_SECRET, ...extra };
}

const request = (path, init) => new Request(`https://example.test${path}`, init);
const json = (body, init = {}) => ({ method: 'POST', body: JSON.stringify(body), ...init });

async function withFetch(stub, run) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}

function upstreamStub(overrides = {}) {
  const state = {
    entitlement: overrides.entitlement ?? 1, price: '0', currency: 'JPY', offerExists: true,
    size: APK_BYTES.length, md5: APK_MD5, versionCode: 972240, apkStatus: 200,
    downloadInfoCode: 0, itemCode: 0,
    itemId: PICO_ITEM_ID, packageName: 'com.vrchat.android', name: 'VRChat', ...overrides,
  };
  const calls = [];
  const stub = async (url, init = {}) => {
    const target = String(url);
    calls.push({ url: target, body: init.body ?? null, headers: init.headers ?? {} });
    if (target.includes('/passport/email/send_code/')) return new Response('{"message":"success","data":{}}');
    if (target.includes('/passport/app/email/code_login/')) {
      return new Response('{"message":"success","data":{"user_id_str":"4711"}}', {
        headers: { 'x-tt-token': 'token-abc', 'set-cookie': 'sid=xyz; Path=/; HttpOnly' },
      });
    }
    if (target.includes('/api/app/v1/item/info')) {
      return new Response(`{"code":${state.itemCode},"data":{"item_id":${state.itemId},"package_name":"${state.packageName}","name":"${state.name}","price":"${state.price}","currency":"${state.currency}","version_code":${state.versionCode},"entitlement_status":${state.entitlement},"is_offer_exist":${state.offerExists}}}`);
    }
    if (target.includes('/api/app/v1/item/price')) {
      if (state.grantOnAcquire) state.entitlement = 1;
      return new Response(`{"code":0,"data":{"free":true,"order_id":9001}}`);
    }
    if (target.includes('/api/app/v1/download/info')) {
      return new Response(`{"code":${state.downloadInfoCode},"data":{"item_id":${state.itemId},"package":{"package_name":"${state.packageName}","version_code":${state.versionCode},"version":"1.2.3","size":${state.size},"md5":"${state.md5}","path":"https://cdn.picoxr.com/apk/vrchat.apk"}}}`);
    }
    if (target.includes('cdn.picoxr.com')) {
      const partial = state.apkStatus === 206;
      return new Response(partial ? APK_BYTES.subarray(0, 4) : APK_BYTES, {
        status: state.apkStatus,
        headers: {
          'content-length': String(partial ? 4 : APK_BYTES.length),
          etag: `"${APK_MD5}"`,
          ...(partial ? { 'content-range': `bytes 0-3/${APK_BYTES.length}` } : {}),
        },
      });
    }
    throw new Error(`unexpected upstream request: ${target}`);
  };
  return { stub, calls, state };
}

async function signIn(env, email = 'player@example.com') {
  const response = await worker.fetch(request('/api/account/login', json({ email, code: '123456' })), env);
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';')[0];
}

test('player path links the website to the repo, guide, and clients', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const english = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8');
  const chinese = readFileSync(new URL('../../../README.zh-CN.md', import.meta.url), 'utf8');
  assert.match(html, /href="https:\/\/github\.com\/nkanf-dev\/pico-store-lab"/);
  assert.match(html, /href="\/guides\/install-global-apps\/"/);
  assert.match(html, /href="\/download\/"/);
  assert.match(html, /aria-label="主导航"/);
  for (const guide of [english, chinese]) {
    assert.match(guide, /<a id="player-guide"><\/a>/);
    assert.match(guide, /send-code --email you@example\.com/);
    assert.match(guide, /search 'YouTube VR'/);
    assert.match(guide, /download --item-id 7270207384512020485/);
  }
});

test('web downloader is wired into the page, script, and guide', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const script = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  for (const id of ['account-form', 'send-code', 'sign-in', 'download-card', 'download-apk', 'download-direct', 'sign-out']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /id="download-apk"[^>]*download/);
  assert.match(script, /\/api\/download\/info/);
  for (const readme of ['../../../README.md', '../../../README.zh-CN.md']) {
    assert.match(readFileSync(new URL(readme, import.meta.url), 'utf8'), /### 1\. (?:Download from the website|在网页下载)/);
  }
});

test('Virtual Desktop and sign-in guides are available in both languages', () => {
  for (const prefix of ['', 'en/']) {
    const root = new URL(`../dist/${prefix}`, import.meta.url);
    const home = readFileSync(new URL('index.html', root), 'utf8');
    const app = readFileSync(new URL('apps/virtual-desktop/index.html', root), 'utf8');
    const vrchat = readFileSync(new URL('apps/vrchat/index.html', root), 'utf8');
    const downloads = readFileSync(new URL('download/index.html', root), 'utf8');
    const guide = readFileSync(new URL('guides/international-sign-in/index.html', root), 'utf8');
    const technical = readFileSync(new URL('guides/how-adaptation-works/index.html', root), 'utf8');
    assert.match(home, /Virtual Desktop/);
    assert.match(home, /data-home-region="cn"/);
    assert.match(home, /JigSpace/);
    assert.match(home, /data-cn-featured="space"/);
    assert.match(home, /data-cn-featured="other"/);
    assert.match(home, /WPS Office/);
    assert.match(home, /(?:推荐应用|FEATURED APPS)/);
    assert.match(home, /class="hero-art"/);
    assert.doesNotMatch(home, /class="art-caption"/);
    assert.doesNotMatch(home, /PICO STORE LAB \/ OPEN SOURCE/);
    if (!prefix) assert.match(home, /一台头显，/);
    assert.match(app, /Virtual Desktop/);
    assert.match(app, /"price":""/);
    assert.match(app, /class="adapted-download-notice"/);
    assert.match(app, /href="#downloader"/);
    assert.match(downloads, /client-adaptation-note/);
    assert.doesNotMatch(vrchat, /class="adapted-download-notice"/);
    assert.match(vrchat, /adaptation-note[^>]*>[^<]*(?:VRChat|PICO sign-in)/);
    assert.match(guide, /how-adaptation-works/);
    assert.match(technical, /international-sign-in/);
  }
});

test('standalone search, catalog and detail pages render their own controls', () => {
  const dist = new URL('../dist/', import.meta.url);
  for (const prefix of ['', 'en/']) {
    const searchHtml = readFileSync(new URL(`${prefix}search/index.html`, dist), 'utf8');
    const allAppsHtml = readFileSync(new URL(`${prefix}all-apps/index.html`, dist), 'utf8');
    const favoritesHtml = readFileSync(new URL(`${prefix}favorites/index.html`, dist), 'utf8');
    const guideHtml = readFileSync(new URL(`${prefix}guides/install-global-apps/index.html`, dist), 'utf8');
    const allAppsScript = readFileSync(new URL('all-apps.js', dist), 'utf8');
    const searchScript = readFileSync(new URL('search.js', dist), 'utf8');
    const favoritesScript = readFileSync(new URL('favorites.js', dist), 'utf8');
    const sharedPico = readFileSync(new URL('pico.js', dist), 'utf8');
    const detailHtml = readFileSync(new URL(`${prefix}app/index.html`, dist), 'utf8');
    assert.match(searchScript, /import \{ isFreePrice, isPaidPrice \} from '\/pico\.js'/);
    assert.match(favoritesScript, /import \{ isFreePrice, isPaidPrice \} from '\/pico\.js'/);
    assert.match(sharedPico, /export function isFreePrice/);
    assert.match(sharedPico, /export function isPaidPrice/);
    assert.match(searchHtml, /id="search-form"/);
    assert.match(searchHtml, /href="[^"]*\/all-apps\/"/);
    assert.match(searchHtml, /id="device-select"/);
    assert.match(searchHtml, /id="search-category"/);
    assert.match(searchHtml, /id="search-price"/);
    assert.match(searchHtml, /id="search-sort"/);
    assert.match(searchHtml, /<option value="role">(?:角色|Role)<\/option>/);
    assert.match(searchHtml, /<option value="play">(?:扮演|Play)<\/option>/);
    assert.match(searchHtml, /<option value="news">(?:新闻|News)<\/option>/);
    assert.doesNotMatch(searchHtml, /<label for="search-word">/);
    assert.doesNotMatch(searchHtml, /class="price-option"/);
    assert.match(searchHtml, /id="search-word"[^>]*placeholder="(?:应用名称|App name)"/);
    assert.match(allAppsHtml, /id="all-apps-search-word"[^>]*placeholder="(?:应用名称|App name)"/);
    assert.match(allAppsHtml, /id="all-apps-results"/);
    assert.match(favoritesHtml, /id="favorites-results"/);
    assert.match(favoritesHtml, /id="favorites-count"/);
    assert.match(favoritesHtml, /id="favorites-search-form"/);
    assert.match(favoritesHtml, /id="favorites-region-filter"/);
    assert.match(favoritesHtml, /href="[^"]*\/favorites\/"[^>]*class="active"/);
    assert.doesNotMatch(favoritesHtml, /PICO STORE LAB ·/);
    assert.doesNotMatch(favoritesHtml, /id="device-select"/);
    assert.doesNotMatch(favoritesHtml, /id="region-global"/);
    assert.doesNotMatch(guideHtml, /PICO STORE LAB ·/);
    assert.doesNotMatch(allAppsHtml, /PICO STORE LAB ·/);
    assert.match(searchHtml, /id="search-count"/);
    assert.match(allAppsHtml, /id="device-select"/);
    assert.doesNotMatch(allAppsHtml, /all-apps-filter-toggle|all-apps-filter-panel/);
    assert.match(allAppsHtml, /class="all-apps-filter">\s*<form id="all-apps-search-form"/);
    assert.match(allAppsHtml, /id="all-apps-search-word"/);
    assert.ok(allAppsHtml.indexOf('id="all-apps-search-form"') < allAppsHtml.indexOf('id="all-apps-category"'), 'search form precedes filters');
    assert.match(allAppsHtml, /id="all-apps-category"/);
    assert.match(allAppsHtml, /id="all-apps-price"/);
    assert.match(allAppsHtml, /id="all-apps-sort"/);
    assert.match(allAppsHtml, /<option value="role">(?:角色|Role)<\/option>/);
    assert.match(allAppsHtml, /<option value="play">(?:扮演|Play)<\/option>/);
    assert.match(allAppsHtml, /<option value="news">(?:新闻|News)<\/option>/);
    assert.match(allAppsHtml, /value="B3110"/);
    assert.match(allAppsHtml, /value="A8A10"/);
    assert.match(allAppsHtml, /value="A8110"/);
    assert.match(allAppsHtml, /value="A7H10">PICO Neo3<\/option>/);
    assert.doesNotMatch(allAppsHtml, /PICO 4 Ultra \(A9210\)/);
    assert.ok(allAppsHtml.indexOf('id="device-select"') < allAppsHtml.indexOf('id="region-global"'), 'device control precedes store region');
    assert.match(allAppsScript, /store-sort/);
    assert.match(allAppsScript, /A7H10/);
    assert.match(allAppsScript, /\/api\/apps\?/);
    assert.match(allAppsScript, /pageSize/);
    assert.match(allAppsScript, /order:\s*sortDirection/);
    assert.match(allAppsScript, /searchFailed:\s*'暂时无法搜索/);
    assert.doesNotMatch(allAppsHtml, /id="all-apps-query"/);
    assert.doesNotMatch(allAppsHtml, /id="all-apps-pagination"/);
    assert.match(allAppsHtml, /class="store-toolbar"/);
    assert.match(allAppsHtml, /data-view-switch data-view-page="all-apps"/);
    assert.match(detailHtml, /id="app-breadcrumb-link"/);
    assert.match(detailHtml, /class="app-guide"/);
  }
});

test('the page, the script, and both locales stay in agreement', () => {
  const dist = new URL('../dist/', import.meta.url);
  const html = ['index.html', 'app/index.html', 'search/index.html', 'all-apps/index.html', 'apps/vrchat/index.html']
    .map(path => readFileSync(new URL(path, dist), 'utf8')).join('\n');
  const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map(match => match[1]));
  // These legacy single-page controls remain behind optional guards in app.js;
  // the standalone /all-apps/ page owns the live catalog UI now.
  const legacyOptional = new Set([
    'all-apps-tools', 'all-apps-load', 'catalog-items',
    'all-apps-query', 'all-apps-sort', 'all-apps-category', 'all-apps-price',
    'all-apps-pagination', 'all-apps-page', 'all-apps-prev', 'all-apps-next',
  ]);
  for (const [, name] of source.matchAll(/\$\('([^']+)'\)/g)) {
    if (legacyOptional.has(name)) continue;
    assert.ok(htmlIds.has(name), `app.js references #${name}, which no built page defines`);
  }
  const start = source.indexOf('const translations = {');
  const literal = source.slice(source.indexOf('{', start), source.indexOf('\n};', start) + 3);
  const translations = new Function(`return ${literal}`)(); // string-only literal
  const english = new Set(Object.keys(translations.en));
  const chinese = new Set(Object.keys(translations['zh-CN']));
  assert.deepEqual([...english].sort(), [...chinese].sort(), 'both locales must define the same keys');
  const errorBlock = source.slice(source.indexOf('const ERROR_KEYS = {'));
  const used = new Set([
    ...[...html.matchAll(/data-i18n(?:-placeholder)?="([^"]+)"/g)].map(match => match[1]),
    ...[...source.matchAll(/\bt\('([A-Za-z0-9_]+)'\)/g)].map(match => match[1]),
    ...[...errorBlock.slice(0, errorBlock.indexOf('\n};')).matchAll(/: '([A-Za-z0-9_]+)'/g)].map(match => match[1]),
  ]);
  assert.ok(used.size > 40, `expected a meaningful key set, got ${used.size}`);
  for (const key of used) assert.ok(english.has(key), `missing translation key: ${key}`);
});

function publicResponse(versionCode = 972240) {
  const body = `{"code":0,"data":{"item_id":${PICO_ITEM_ID},"package_name":"com.vrchat.android","name":"VRChat","price":"0","version_code":${versionCode}}}`;
  return new Response(body, { status: 200 });
}

test('scheduled check stores and serves a public release snapshot', async () => {
  const db = openLocalD1();
  try {
    const env = { DB: db };
    const result = await checkForRelease(env, async () => publicResponse(), () => new Date('2026-09-18T01:00:00Z'));
    assert.equal(result.ok, true);
    assert.equal(result.state.latestVersionCode, 972240);
    await checkForRelease(env, async () => publicResponse(), () => new Date('2026-09-19T01:00:00Z'));
    const response = await worker.fetch(new Request('https://example.test/api/releases'), env);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).releases.length, 1);
  } finally { db.close(); }
});

test('tracking stays independent for a second catalog app', async () => {
  const db = openLocalD1();
  const target = { itemId: SECOND_ITEM_ID, packageName: 'com.google.android.apps.youtube.vr.pico', name: 'YouTube VR' };
  try {
    const env = { DB: db };
    const response = () => new Response(`{"code":0,"data":{"item_id":${SECOND_ITEM_ID},"package_name":"com.google.android.apps.youtube.vr.pico","name":"YouTube VR","version_code":18713000,"price":"0"}}`);
    await checkForRelease(env, async () => response(), () => new Date('2026-09-18T02:00:00Z'), target);
    assert.equal((await readReleaseState(db, target.itemId)).latestVersionCode, 18713000);
    assert.equal(await readReleaseState(db), null);
    const api = await worker.fetch(new Request('https://example.test/api/catalog'), env);
    const entries = await api.json();
    assert.equal(entries.length, 3);
    assert.equal(entries[1].state.name, 'YouTube VR');
  } finally { db.close(); }
});

test('atomic writes retain higher version and prevent an old failure from hiding success', async () => {
  const db = openLocalD1();
  try {
    await recordReleaseSuccess(db, product, '2026-09-18T01:00:00Z');
    await recordReleaseSuccess(db, { ...product, versionCode: 980000 }, '2026-09-18T02:00:00Z');
    await recordReleaseSuccess(db, { ...product, name: 'Outdated metadata' }, '2026-09-18T02:30:00Z');
    await recordReleaseFailure(db, '2026-09-18T01:30:00Z', '2026-09-18T03:00:00Z');
    const state = await readReleaseState(db);
    assert.equal(state.latestVersionCode, 980000);
    assert.equal(state.name, 'VRChat');
    assert.deepEqual(state.releases.map(release => release.versionCode), [972240, 980000]);
    assert.equal(state.stale, false);
    await recordReleaseFailure(db, '2026-09-18T03:30:00Z', '2026-09-18T04:00:00Z');
    assert.equal((await readReleaseState(db)).stale, true);
  } finally { db.close(); }
});

test('unconfigured release database does not claim a live result', async () => {
  const response = await worker.fetch(new Request('https://example.test/api/releases'), {});
  assert.equal(response.status, 503);
});

test('verification codes are proxied once and then throttled per email', async () => {
  const env = testEnv();
  const { stub, calls } = upstreamStub();
  try {
    await withFetch(stub, async () => {
      const invalid = await worker.fetch(request('/api/account/send-code', json({ email: 'not-an-email' })), env);
      assert.equal(invalid.status, 400);
      assert.equal((await invalid.json()).error, 'invalid_email');
      for (let attempt = 0; attempt < 5; attempt++) {
        const sent = await worker.fetch(request('/api/account/send-code', json({ email: 'player@example.com' })), env);
        assert.equal(sent.status, 200);
        assert.equal((await sent.json()).sent, true);
      }
      const throttled = await worker.fetch(request('/api/account/send-code', json({ email: 'player@example.com' })), env);
      assert.equal(throttled.status, 429);
      assert.equal((await throttled.json()).error, 'rate_limited');
    });
    assert.equal(calls.filter(call => call.url.includes('/passport/email/send_code/')).length, 5, 'throttled attempts never reach PICO');
    const body = new URLSearchParams(calls[0].body);
    assert.match(body.get('email'), /^[0-9a-f]+$/, 'the email travels XOR-encoded like the mobile client');
  } finally { env.DB.close(); }
});

test('login stores an opaque session and rejects cross-site posts', async () => {
  const env = testEnv();
  const { stub } = upstreamStub();
  try {
    await withFetch(stub, async () => {
      const crossed = await worker.fetch(request('/api/account/login', json({ email: 'a@b.c', code: '123456' }, {
        headers: { Origin: 'https://evil.test' },
      })), env);
      assert.equal(crossed.status, 403);
      assert.equal((await crossed.json()).error, 'origin_rejected');
      const badCode = await worker.fetch(request('/api/account/login', json({ email: 'a@b.c', code: 'abc' })), env);
      assert.equal(badCode.status, 400);
      const anonymousSession = { authenticated: false,
        regions: { global: { authenticated: false }, cn: { authenticated: false } } };
      const anonymous = await worker.fetch(request('/api/account/session'), env);
      assert.deepEqual(await anonymous.json(), anonymousSession);
      const cookie = await signIn(env);
      const session = await worker.fetch(request('/api/account/session', { headers: { cookie } }), env);
      assert.equal((await session.json()).email, 'player@example.com');
      const row = await env.DB.prepare('SELECT token_hash, credentials, email FROM sessions').bind().first();
      assert.ok(row);
      assert.equal(row.email, 'player@example.com');
      assert.ok(!row.credentials.includes('token-abc'), 'PICO credentials are sealed, not stored in clear');
      assert.ok(!row.token_hash.includes(cookie.split('=')[1]), 'only the cookie hash is stored');
      const loggedOut = await worker.fetch(request('/api/account/logout', json({}, { headers: { cookie } })), env);
      assert.match(loggedOut.headers.get('set-cookie'), /psl_session=;/);
      assert.deepEqual(await (await worker.fetch(request('/api/account/session', { headers: { cookie } }), env)).json(), anonymousSession);
    });
  } finally { env.DB.close(); }
});

test('concurrent region saves and logout merge instead of overwriting a stale vault', async () => {
  const db = openLocalD1();
  const key = await deriveSessionKey(SESSION_SECRET);
  try {
    const { token } = await createSession(db, key, {
      region: 'global', label: 'old-global', auth: { uid: 'old-global', cookies: {} },
    });
    const [globalSave, cnSave] = await Promise.all([
      saveRegionSession(db, key, { token, region: 'global', label: 'new-global', auth: { uid: 'new-global', cookies: {} } }),
      saveRegionSession(db, key, { token, region: 'cn', label: 'new-cn', auth: { uid: 'new-cn', cookies: {} } }),
    ]);
    assert.ok(globalSave);
    assert.ok(cnSave);
    let session = await readSession(db, key, `psl_session=${token}`);
    assert.equal(session.regions.global.auth.uid, 'new-global');
    assert.equal(session.regions.cn.auth.uid, 'new-cn');

    await Promise.all([
      clearRegionSession(db, key, token, 'cn'),
      saveRegionSession(db, key, { token, region: 'global', label: 'latest-global', auth: { uid: 'latest-global', cookies: {} } }),
    ]);
    session = await readSession(db, key, `psl_session=${token}`);
    assert.equal(session.regions.global.auth.uid, 'latest-global');
    assert.equal(session.regions.cn, null);
  } finally { db.close(); }
});

test('session reads renew D1 at most once per refresh interval', async () => {
  const db = openLocalD1();
  const key = await deriveSessionKey(SESSION_SECRET);
  const start = new Date('2026-10-01T00:00:00Z');
  try {
    const { token } = await createSession(db, key, {
      region: 'global', auth: { uid: '1', cookies: {} }, now: start,
    });
    const cookie = `psl_session=${token}`;
    const initial = await db.prepare('SELECT last_used_at, expires_at FROM sessions').bind().first();
    const recent = await readSession(db, key, cookie, new Date('2026-10-01T00:30:00Z'));
    assert.equal(recent.expiresAt, initial.expires_at);
    assert.deepEqual(await db.prepare('SELECT last_used_at, expires_at FROM sessions').bind().first(), initial);

    const renewed = await readSession(db, key, cookie, new Date('2026-10-01T02:00:00Z'));
    assert.equal(renewed.expiresAt, '2026-10-31T02:00:00.000Z');
    const renewedRow = await db.prepare('SELECT last_used_at, expires_at FROM sessions').bind().first();
    assert.equal(renewedRow.last_used_at, '2026-10-01T02:00:00.000Z');
    assert.equal(renewedRow.expires_at, renewed.expiresAt);

    const recentAgain = await readSession(db, key, cookie, new Date('2026-10-01T02:30:00Z'));
    assert.equal(recentAgain.expiresAt, renewed.expiresAt);
    assert.deepEqual(await db.prepare('SELECT last_used_at, expires_at FROM sessions').bind().first(), renewedRow);
  } finally { db.close(); }
});

test('an invalid logout region is rejected without clearing the global session', async () => {
  const env = testEnv();
  const { stub } = upstreamStub();
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const response = await worker.fetch(request('/api/account/logout', json({ region: 'cn-typo' }, {
        headers: { cookie },
      })), env);
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: 'invalid_region' });
      assert.equal(response.headers.get('set-cookie'), null);
      const session = await worker.fetch(request('/api/account/session', { headers: { cookie } }), env);
      assert.equal((await session.json()).regions.global.authenticated, true);
    });
  } finally { env.DB.close(); }
});

test('China SMS rejects malformed mobile numbers before contacting PICO', async () => {
  const env = testEnv();
  try {
    const badMobile = await worker.fetch(
      request('/api/account/cn/send-code', json({ mobile: '123', countryCode: '86' })), env);
    assert.equal(badMobile.status, 400);
    assert.equal((await badMobile.json()).error, 'invalid_mobile');
    const badMainland = await worker.fetch(
      request('/api/account/cn/login', json({ mobile: '1280013800', code: '123456', countryCode: '86' })), env);
    assert.equal(badMainland.status, 400);
    assert.equal((await badMainland.json()).error, 'invalid_mobile');
    const shortCode = await worker.fetch(
      request('/api/account/cn/login', json({ mobile: '13800138000', code: '12', countryCode: '86' })), env);
    assert.equal(shortCode.status, 400);
  } finally { env.DB.close(); }
});

test('China SMS uses the official SSO web flow and logs in with its mobile ticket', async () => {
  const env = testEnv();
  const calls = [];
  const stub = async (url, init = {}) => {
    const target = String(url);
    calls.push({ url: target, body: String(init.body ?? ''), headers: init.headers ?? {} });
    if (target.includes('/send_activation_code/v2/')) {
      assert.match(target, /aid=264297/);
      assert.match(calls.at(-1).body, /mix_mode=1/);
      assert.match(calls.at(-1).body, /mobile=[0-9a-f]+/);
      return Response.json({ error_code: 0, mobile_ticket: 'mobile_ticket_TESTTICKET123' }, {
        headers: { 'set-cookie': 'passport_csrf_token=send-cookie; Path=/; HttpOnly' },
      });
    }
    if (target.includes('/quick_login/v2/')) {
      assert.match(calls.at(-1).body, /mobile_ticket=mobile_ticket_TESTTICKET123/);
      assert.match(String(calls.at(-1).headers.Cookie), /passport_csrf_token=send-cookie/);
      return Response.json({ error_code: 0, data: { user_id_str: '4711' } }, {
        headers: { 'set-cookie': 'sessionid=web-session; Domain=.picoxr.com; Path=/; HttpOnly' },
      });
    }
    throw new Error(`unexpected upstream request: ${target}`);
  };
  try {
    await withFetch(stub, async () => {
      const sent = await worker.fetch(
        request('/api/account/cn/send-code', json({ mobile: '13000000000', countryCode: '86' })), env);
      assert.equal(sent.status, 200);
      const sentBody = await sent.json();
      assert.equal(sentBody.mobileTicket, 'mobile_ticket_TESTTICKET123');
      assert.equal(sentBody.ssoCookies.passport_csrf_token, 'send-cookie');

      const login = await worker.fetch(request('/api/account/cn/login', json({
        mobile: '13000000000', countryCode: '86', code: '123456', mobileTicket: sentBody.mobileTicket,
        ssoCookies: sentBody.ssoCookies,
      })), env);
      assert.equal(login.status, 200);
      assert.match(login.headers.get('set-cookie'), /psl_session=/);
      const session = await worker.fetch(request('/api/account/session', {
        headers: { cookie: login.headers.get('set-cookie').split(';')[0] },
      }), env);
      const state = await session.json();
      assert.equal(state.regions.cn.authenticated, true);
      assert.equal(state.regions.cn.label, '+86 13000000000');
      assert.equal(calls.filter(call => call.url.includes('matrix-cn')).length, 0);
    });
  } finally { env.DB.close(); }
});

test('China SMS follows the SSO service redirect to collect store cookies', async () => {
  const env = testEnv();
  const calls = [];
  const stub = async (url, init = {}) => {
    const target = String(url);
    calls.push({ url: target, headers: init.headers ?? {} });
    if (target.includes('/send_activation_code/v2/')) {
      return Response.json({ error_code: 0, mobile_ticket: 'mobile_ticket_REDIRECT123' });
    }
    if (target.includes('/quick_login/v2/')) {
      return Response.json({
        error_code: 0, user_id: '4711', redirect_url: 'https://store.picoxr.com/',
      });
    }
    if (target === 'https://store.picoxr.com/') {
      return new Response('', {
        status: 200,
        headers: { 'set-cookie': 'sessionid=store-session; Domain=.picoxr.com; Path=/; HttpOnly' },
      });
    }
    throw new Error(`unexpected upstream request: ${target}`);
  };
  try {
    await withFetch(stub, async () => {
      const sent = await worker.fetch(
        request('/api/account/cn/send-code', json({ mobile: '13000000000', countryCode: '86' })), env);
      const sentBody = await sent.json();
      const login = await worker.fetch(request('/api/account/cn/login', json({
        mobile: '13000000000', countryCode: '86', code: '123456',
        mobileTicket: sentBody.mobileTicket, ssoCookies: sentBody.ssoCookies,
      })), env);
      assert.equal(login.status, 200);
      assert.ok(calls.some(call => call.url === 'https://store.picoxr.com/'));
      const session = await worker.fetch(request('/api/account/session', {
        headers: { cookie: login.headers.get('set-cookie').split(';')[0] },
      }), env);
      const state = await session.json();
      assert.equal(state.regions.cn.authenticated, true);
    });
  } finally { env.DB.close(); }
});

test('China SSO accepts a redirect login response and follows its Location', async () => {
  const calls = [];
  const auth = await loginWithCnSso('13000000000', '123456', {
    mobileTicket: 'mobile_ticket_REDIRECTLOGIN',
  }, async url => {
    calls.push(String(url));
    if (calls.length === 1) {
      return new Response(null, { status: 302, headers: {
        location: 'https://store.picoxr.com/',
        'set-cookie': 'sessionid=redirect-session; Path=/; HttpOnly',
      } });
    }
    return new Response(null, { status: 200 });
  });
  assert.equal(auth.cookies.sessionid, 'redirect-session');
  assert.deepEqual(calls, [
    'https://sso.picoxr.com/quick_login/v2/?aid=264297&account_sdk_source=sso&sdk_version=2.2.2&language=zh',
    'https://store.picoxr.com/',
  ]);
});

test('China SSO never forwards session cookies to an HTTP redirect', async () => {
  const calls = [];
  const auth = await loginWithCnSso('13000000000', '123456', {
    mobileTicket: 'mobile_ticket_HTTPSONLY',
  }, async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json({ error_code: 0, data: { redirect_url: 'http://store.picoxr.com/' } }, {
      headers: { 'set-cookie': 'sessionid=web-session; Path=/; HttpOnly' },
    });
  });
  assert.equal(auth.cookies.sessionid, 'web-session');
  assert.equal(calls.length, 1, 'the insecure redirect must not be fetched');
});

test('China SMS login requires the ticket returned by send-code', async () => {
  const env = testEnv();
  try {
    const response = await worker.fetch(request('/api/account/cn/login', json({
      mobile: '13000000000', countryCode: '86', code: '123456',
    })), env);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'code_expired');
  } finally { env.DB.close(); }
});

test('the all-apps endpoint aggregates section pages and supports sorting in either direction', async () => {
  const env = testEnv();
  const items = [
    { item_id: 1, package_name: 'com.example.alpha', name: 'Alpha', version_code: 1, price: '0', currency: 'USD', score: 4.0, cover: { square: 'https://cdn.example/a.png' }, detail: { app_update_time: '100', app_publisher: 'A', app_genres: 'Game', app_version: '2.10.0' } },
    { item_id: 2, package_name: 'com.example.beta', name: 'Beta', version_code: 2, price: '5.99', currency: 'USD', score: 4.8, cover: { square: 'https://cdn.example/b.png' }, detail: { app_update_time: '200', app_publisher: 'B', app_genres: 'App', app_version: '2.2.0' } },
    { item_id: 3, package_name: 'com.example.gamma', name: 'Gamma', version_code: 3, price: '0', currency: 'USD', score: 0, detail: { app_update_time: '150' } },
  ];
  const sectionCalls = [];
  const stub = async (url, init = {}) => {
    const body = JSON.parse(init.body ?? '{}');
    sectionCalls.push({ section: body.section_id, page: body.pageable?.page });
    return Response.json({ code: 0, data: { items, has_more: false } });
  };
  try {
    await withFetch(stub, async () => {
      const updated = await worker.fetch(request('/api/apps?region=global&sort=updated'), env);
      assert.equal(updated.status, 200);
      const updatedBody = await updated.json();
      assert.deepEqual(updatedBody.items.map(item => item.name), ['Beta', 'Gamma', 'Alpha']);
      assert.equal(updatedBody.items[0].updatedAt, 200);
      assert.deepEqual(sectionCalls, [{ section: 51, page: 1 }]);

      const updatedAsc = await (await worker.fetch(request('/api/apps?region=global&sort=updated&order=asc'), env)).json();
      assert.deepEqual(updatedAsc.items.map(item => item.name), ['Alpha', 'Gamma', 'Beta']);

      const comprehensive = await (await worker.fetch(request('/api/apps?region=global&sort=comprehensive'), env)).json();
      assert.deepEqual(comprehensive.items.map(item => item.name), ['Alpha', 'Beta', 'Gamma']);
      assert.deepEqual(comprehensive.items.map(item => item.officialRank), [0, 1, 2]);

      const rating = await (await worker.fetch(request('/api/apps?region=global&sort=rating'), env)).json();
      assert.deepEqual(rating.items.map(item => item.name), ['Beta', 'Alpha', 'Gamma']);
      const ratingAsc = await (await worker.fetch(request('/api/apps?region=global&sort=rating&order=asc'), env)).json();
      assert.deepEqual(ratingAsc.items.map(item => item.name), ['Alpha', 'Beta', 'Gamma']);

      const named = await (await worker.fetch(request('/api/apps?region=global&sort=name'), env)).json();
      assert.deepEqual(named.items.map(item => item.name), ['Alpha', 'Beta', 'Gamma']);
      const namedDesc = await (await worker.fetch(request('/api/apps?region=global&sort=name&order=desc'), env)).json();
      assert.deepEqual(namedDesc.items.map(item => item.name), ['Gamma', 'Beta', 'Alpha']);

      const pricedDesc = await (await worker.fetch(request('/api/apps?region=global&sort=price&order=desc'), env)).json();
      assert.deepEqual(pricedDesc.items.map(item => item.name), ['Beta', 'Alpha', 'Gamma']);

      const versionDesc = await (await worker.fetch(request('/api/apps?region=global&sort=version&order=desc'), env)).json();
      assert.deepEqual(versionDesc.items.map(item => item.name), ['Gamma', 'Alpha', 'Beta']);
      const versionAsc = await (await worker.fetch(request('/api/apps?region=global&sort=version&order=asc'), env)).json();
      assert.deepEqual(versionAsc.items.map(item => item.name), ['Beta', 'Alpha', 'Gamma']);

      const categoryAsc = await (await worker.fetch(request('/api/apps?region=global&sort=category&order=asc'), env)).json();
      assert.deepEqual(categoryAsc.items.map(item => item.name), ['Beta', 'Alpha', 'Gamma']);
      const categoryDesc = await (await worker.fetch(request('/api/apps?region=global&sort=category&order=desc'), env)).json();
      assert.deepEqual(categoryDesc.items.map(item => item.name), ['Alpha', 'Beta', 'Gamma']);

      const invalid = await worker.fetch(request('/api/apps?region=global&sort=wat'), env);
      assert.equal(invalid.status, 400);
      assert.equal((await invalid.json()).error, 'invalid_sort');

      const invalidOrder = await worker.fetch(request('/api/apps?region=global&sort=name&order=sideways'), env);
      assert.equal(invalidOrder.status, 400);
      assert.equal((await invalidOrder.json()).error, 'invalid_sort_order');
    });
  } finally { env.DB.close(); }
});

test('the China all-apps list merges games and apps without duplicates', async () => {
  const env = testEnv();
  const seenSections = [];
  const seenDevices = new Set();
  const stub = async (url, init = {}) => {
    const body = JSON.parse(init.body ?? '{}');
    seenSections.push(body.section_id);
    seenDevices.add(new URL(String(url)).searchParams.get('device_name'));
    const shared = { item_id: 10, package_name: 'com.example.shared', name: 'Shared', version_code: 1, price: '0', currency: 'CNY', score: 4.1, detail: { app_update_time: '300' } };
    const own = body.section_id === 96
      ? { item_id: 11, package_name: 'com.example.game', name: 'Game', version_code: 1, price: '0', currency: 'CNY', score: 4.4, detail: { app_update_time: '310' } }
      : { item_id: 12, package_name: 'com.example.app', name: 'App', version_code: 1, price: '0', currency: 'CNY', score: 4.2, detail: { app_update_time: '320' } };
    return Response.json({ code: 0, data: { items: [shared, own], has_more: false } });
  };
  try {
    await withFetch(stub, async () => {
      const response = await worker.fetch(request('/api/apps?region=cn&sort=updated'), env);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.total, 3);
      assert.deepEqual(body.items.map(item => item.name), ['App', 'Game', 'Shared']);
      assert.deepEqual(seenSections.sort(), [96, 97]);
      assert.deepEqual([...seenDevices], ['A9210']);
    });
  } finally { env.DB.close(); }
});

test('the all-apps endpoint validates and forwards the selected headset', async () => {
  const env = testEnv();
  const seenDevices = new Set();
  const stub = async (url, init = {}) => {
    seenDevices.add(new URL(String(url)).searchParams.get('device_name'));
    return Response.json({ code: 0, data: { items: [{
      item_id: 1, package_name: 'com.example.device', name: 'Device App', version_code: 1,
      price: '0', currency: 'CNY', score: 4, detail: { app_update_time: '100' },
    }], has_more: false } });
  };
  try {
    await withFetch(stub, async () => {
      const response = await worker.fetch(request('/api/apps?region=cn&device=A8A10&lang=zh'), env);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.device, 'A8A10');
      assert.deepEqual([...seenDevices], ['A8A10']);

      const invalid = await worker.fetch(request('/api/apps?region=cn&device=pico-unknown'), env);
      assert.equal(invalid.status, 400);
      assert.equal((await invalid.json()).error, 'invalid_device');

      seenDevices.clear();
      const neo3 = await worker.fetch(request('/api/apps?region=cn&device=A7H10'), env);
      assert.equal(neo3.status, 200);
      assert.equal((await neo3.json()).device, 'A7H10');
      assert.deepEqual([...seenDevices], ['A7H10']);
    });
  } finally { env.DB.close(); }
});

test('China downloads require a China-region session independent of the global one', async () => {
  const env = testEnv();
  try {
    const guarded = await worker.fetch(
      request(`/api/download/info?region=cn&itemId=${PICO_ITEM_ID}&package=com.vrchat.android`), env);
    assert.equal(guarded.status, 401);
    assert.equal((await guarded.json()).error, 'not_authenticated');
  } finally { env.DB.close(); }
});

test('a rejected code never creates a session', async () => {
  const env = testEnv();
  const stub = async url => {
    if (String(url).includes('/passport/app/email/code_login/')) return new Response('{"message":"error","data":{}}');
    throw new Error(`unexpected upstream request: ${url}`);
  };
  try {
    await withFetch(stub, async () => {
      const response = await worker.fetch(request('/api/account/login', json({ email: 'player@example.com', code: '000000' })), env);
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error, 'account_rejected');
      assert.equal(response.headers.get('set-cookie'), null);
      assert.equal(await env.DB.prepare('SELECT token_hash FROM sessions').bind().first(), null);
    });
  } finally { env.DB.close(); }
});

test('letter-and-digit email codes reach PICO and create a session', async () => {
  const env = testEnv();
  const { stub, calls } = upstreamStub();
  try {
    await withFetch(stub, async () => {
      const response = await worker.fetch(request('/api/account/login', json({ email: 'player@example.com', code: 'aB3dE9' })), env);
      assert.equal(response.status, 200);
      assert.ok(response.headers.get('set-cookie'));
      assert.equal(calls.filter(call => call.url.includes('/code_login/')).length, 1);
    });
  } finally { env.DB.close(); }
});

test('an HTTP-successful send-code business rejection is not reported as sent', async () => {
  const env = testEnv();
  try {
    await withFetch(async () => Response.json({ message: 'error', data: { error_code: 1105 } }), async () => {
      const response = await worker.fetch(request('/api/account/send-code', json({ email: 'player@example.com' })), env);
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: 'account_unavailable', upstreamCode: 1105 });
    });
  } finally { env.DB.close(); }
});

test('send-code preserves upstream transport failures without leaking the response body', async () => {
  const env = testEnv();
  try {
    await withFetch(async () => new Response('private upstream details', { status: 503 }), async () => {
      const response = await worker.fetch(request('/api/account/send-code', json({ email: 'player@example.com' })), env);
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: 'upstream_unreachable', upstreamStatus: 503 });
    });
  } finally { env.DB.close(); }
});

test('malformed upstream login responses are 502, not rejected credentials', async () => {
  const env = testEnv();
  try {
    await withFetch(async () => new Response('<html>upstream failure</html>'), async () => {
      const response = await worker.fetch(request('/api/account/login', json({ email: 'player@example.com', code: 'aB3dE9' })), env);
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: 'upstream_invalid_response' });
      assert.equal(response.headers.get('set-cookie'), null);
    });
  } finally { env.DB.close(); }
});

test('an upstream login body read failure remains an upstream failure', async () => {
  const env = testEnv();
  try {
    await withFetch(async () => new Response(new ReadableStream({
      start(controller) { controller.error(new Error('interrupted body')); },
    })), async () => {
      const response = await worker.fetch(request('/api/account/login', json({ email: 'player@example.com', code: 'aB3dE9' })), env);
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: 'upstream_unreachable' });
    });
  } finally { env.DB.close(); }
});

test('downloads require a session and a configured secret, and reject a malformed target', async () => {
  const unconfigured = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`), testEnv({ SESSION_SECRET: undefined }));
  assert.equal(unconfigured.status, 503);
  assert.equal((await unconfigured.json()).error, 'session_secret_missing');
  const env = testEnv();
  try {
    const anonymous = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`), env);
    assert.equal(anonymous.status, 401);
    assert.equal((await anonymous.json()).error, 'not_authenticated');
    const { stub } = upstreamStub();
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      for (const [query, error] of [
        ['itemId=not-an-id&package=x.y', 'invalid_item_id'],
        ['itemId=1234567890123456789', 'invalid_package'],
        [`itemId=${PICO_ITEM_ID}&package=not-a-package`, 'invalid_package'],
      ]) {
        const response = await worker.fetch(request(`/api/download?${query}`, { headers: { cookie } }), env);
        assert.equal(response.status, 400, query);
        assert.equal((await response.json()).error, error, query);
      }
    });
  } finally { env.DB.close(); }
});

test('an app outside our catalog downloads with its package name', async () => {
  const env = testEnv();
  const { stub, calls } = upstreamStub({
    itemId: '1234567890123456789', packageName: 'com.example.delisted', name: 'Delisted App',
  });
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const info = await worker.fetch(
        request('/api/download/info?itemId=1234567890123456789&package=com.example.delisted', { headers: { cookie } }), env,
      );
      assert.equal(info.status, 200);
      const metadata = await info.json();
      assert.equal(metadata.name, 'Delisted App');
      assert.equal(metadata.packageName, 'com.example.delisted');
      assert.equal(metadata.fileName, 'com.example.delisted-972240.apk');
      assert.equal(calls.some(call => call.url.includes('/api/app/v1/download/info')), true);
    });
  } finally { env.DB.close(); }
});

test('download lookup and browser target carry the selected headset', async () => {
  const env = testEnv();
  const { stub, calls } = upstreamStub();
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const info = await worker.fetch(
        request(`/api/download/info?itemId=${PICO_ITEM_ID}&package=com.vrchat.android&device=A8110`, { headers: { cookie } }), env,
      );
      assert.equal(info.status, 200);
      const metadata = await info.json();
      assert.match(metadata.downloadUrl, /device=A8110/);
      const lookup = calls.find(call => call.url.includes('/api/app/v1/download/info'));
      assert.ok(lookup, 'download info upstream was called');
      assert.equal(new URL(lookup.url).searchParams.get('device_name'), 'A8110');
    });
  } finally { env.DB.close(); }
});

test('an entitled free app streams the APK with verifiable metadata', async () => {
  const env = testEnv();
  const { stub, calls } = upstreamStub();
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const info = await worker.fetch(request(`/api/download/info?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(info.status, 200);
      const metadata = await info.json();
      assert.equal(metadata.available, true);
      assert.equal(metadata.md5, APK_MD5);
      assert.equal(metadata.size, APK_BYTES.length);
      assert.equal(metadata.fileName, 'com.vrchat.android-972240.apk');
      assert.equal(metadata.downloadUrl, `/api/download?itemId=${PICO_ITEM_ID}&package=com.vrchat.android`);
      assert.equal(metadata.directUrl, 'https://cdn.picoxr.com/apk/vrchat.apk');

      const apk = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(apk.status, 200);
      assert.equal(apk.headers.get('content-type'), 'application/vnd.android.package-archive');
      assert.equal(apk.headers.get('content-disposition'), 'attachment; filename="com.vrchat.android-972240.apk"; filename*=UTF-8\'\'com.vrchat.android-972240.apk');
      assert.equal(apk.headers.get('content-length'), String(APK_BYTES.length));
      assert.equal(apk.headers.get('etag'), `"${APK_MD5}"`);
      assert.equal(apk.headers.get('x-apk-md5'), APK_MD5);
      assert.equal(apk.headers.get('digest'), null, 'metadata checksum is not a byte verification claim');
      assert.equal(apk.headers.get('cache-control'), 'private, no-store');
      assert.deepEqual(new Uint8Array(await apk.arrayBuffer()), APK_BYTES);
      assert.equal(calls.filter(call => call.url.includes('/api/app/v1/item/price')).length, 0, 'an entitled account is never charged');
    });
  } finally { env.DB.close(); }
});

test('GET download routes never acquire an unowned free app', async () => {
  const env = testEnv();
  const { stub, calls } = upstreamStub({ entitlement: 2, grantOnAcquire: true });
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      for (const route of ['download/info', 'download', 'download?direct=1']) {
        const separator = route.includes('?') ? '&' : '?';
        const response = await worker.fetch(request(`/api/${route}${separator}itemId=${PICO_ITEM_ID}`, {
          headers: { cookie, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate' },
        }), env);
        assert.equal(response.status, 402, route);
        assert.equal((await response.json()).canAcquire, true);
      }
      assert.equal(calls.filter(call => call.url.includes('/item/price')).length, 0);
      assert.equal(calls.filter(call => call.url.includes('/download/info')).length, 0);
    });
  } finally { env.DB.close(); }
});

test('explicit same-origin acquisition grants a free app before download', async () => {
  const env = testEnv();
  const { stub, calls } = upstreamStub({ entitlement: 2, grantOnAcquire: true });
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const body = { itemId: PICO_ITEM_ID, packageName: 'com.vrchat.android' };
      for (const origin of [undefined, 'https://evil.test', 'null']) {
        const denied = await worker.fetch(request('/api/download/acquire', json(body, {
          headers: { cookie, ...(origin ? { Origin: origin } : {}) },
        })), env);
        assert.equal(denied.status, 403);
      }
      assert.equal(calls.filter(call => call.url.includes('/item/price')).length, 0);
      const acquired = await worker.fetch(request('/api/download/acquire', json(body, {
        headers: { cookie, Origin: 'https://example.test' },
      })), env);
      assert.equal(acquired.status, 200);
      assert.equal((await acquired.json()).available, true);
      const apk = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(apk.status, 200);
      assert.equal(calls.filter(call => call.url.includes('/api/app/v1/item/price')).length, 1);
      assert.match(calls.find(call => call.url.includes('/item/price')).body, /"is_free_entitlment":true/);
      assert.deepEqual(new Uint8Array(await apk.arrayBuffer()), APK_BYTES);
    });
  } finally { env.DB.close(); }
});

test('the direct route hands out PICO\'s own CDN link', async () => {
  const env = testEnv();
  const { stub } = upstreamStub();
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const response = await worker.fetch(
        request(`/api/download?itemId=${PICO_ITEM_ID}&direct=1`, { headers: { cookie } }), env,
      );
      assert.equal(response.status, 302);
      assert.equal(response.headers.get('location'), 'https://cdn.picoxr.com/apk/vrchat.apk');
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
    });
  } finally { env.DB.close(); }
});

test('only direct=1 redirects; false-like or other values still stream', async () => {
  const env = testEnv();
  const { stub } = upstreamStub();
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      for (const direct of ['0', 'false', '', '2']) {
        const response = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}&direct=${direct}`, { headers: { cookie } }), env);
        assert.equal(response.status, 200, direct);
        assert.equal(response.headers.get('location'), null);
        assert.deepEqual(new Uint8Array(await response.arrayBuffer()), APK_BYTES);
      }
    });
  } finally { env.DB.close(); }
});

test('a paid app the account does not own is an account problem, not a policy one', async () => {
  const env = testEnv();
  const { stub, calls } = upstreamStub({ entitlement: 0, price: '19.99' });
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const response = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(response.status, 402);
      assert.deepEqual(await response.json(), { error: 'entitlement_required', reason: 'not_in_account', price: '19.99', canAcquire: false });
      assert.equal(calls.filter(call => call.url.includes('/item/price')).length, 0, 'a paid app is never claimed as if it were free');
    });
  } finally { env.DB.close(); }
});

test('ownership decides access: a paid app already in the account downloads', async () => {
  const env = testEnv();
  const { stub } = upstreamStub({ entitlement: 1, price: '19.99' });
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const apk = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(apk.status, 200);
      assert.deepEqual(new Uint8Array(await apk.arrayBuffer()), APK_BYTES);
    });
  } finally { env.DB.close(); }
});

test('large or stale APK metadata does not block a usable CDN result', async () => {
  const env = testEnv();
  const giant = 900 * 1024 * 1024;
  const { stub } = upstreamStub({ size: giant });
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const info = await worker.fetch(request(`/api/download/info?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(info.status, 200);
      assert.equal((await info.json()).size, giant);
      const apk = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(apk.status, 200);
      assert.equal(apk.headers.get('x-apk-metadata-notice'), 'size_changed');
      assert.deepEqual(new Uint8Array(await apk.arrayBuffer()), APK_BYTES);
    });
  } finally { env.DB.close(); }
});

test('incomplete APK metadata from PICO fails the download', async () => {
  const env = testEnv();
  const { stub } = upstreamStub({ md5: 'not-a-digest' });
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const response = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(response.status, 502);
      assert.equal((await response.json()).error, 'apk_metadata_unavailable');
    });
  } finally { env.DB.close(); }
});

test('range requests resume a partial download', async () => {
  const env = testEnv();
  const { stub } = upstreamStub({ apkStatus: 206 });
  try {
    await withFetch(stub, async () => {
      const cookie = await signIn(env);
      const response = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`, {
        headers: { cookie, Range: 'bytes=0-3' },
      }), env);
      assert.equal(response.status, 206);
      assert.equal(response.headers.get('content-range'), `bytes 0-3/${APK_BYTES.length}`);
      assert.equal(response.headers.get('content-length'), '4');
      assert.equal((await response.arrayBuffer()).byteLength, 4);
    });
  } finally { env.DB.close(); }
});

test('If-Range uses the CDN entity tag and recovers when a CDN ignores the condition', async () => {
  const info = { url: 'https://cdn.example.test/current.apk', md5: APK_MD5, size: APK_BYTES.length, versionCode: 2, version: '2' };
  const etag = '"cdn-current-object"';
  for (const [validator, partial] of [
    [etag, true], [null, true], ['"00000000000000000000000000000000"', false],
    [`W/${etag}`, false], ['Thu, 17 Sep 2026 00:00:00 GMT', false],
  ]) {
    let attempts = 0;
    const response = await apkResponse(info, 'app.apk', request('/api/download', {
      headers: { Range: 'bytes=4-', ...(validator ? { 'If-Range': validator } : {}) },
    }), async (_url, init) => {
      const range = new Headers(init.headers).get('range');
      attempts++;
      assert.equal(new Headers(init.headers).get('if-range'), range ? validator : null);
      return new Response(range ? APK_BYTES.subarray(4) : APK_BYTES, {
        status: range ? 206 : 200,
        headers: { ETag: etag, 'Content-Length': String(range ? 4 : APK_BYTES.length),
          ...(range ? { 'Content-Range': 'bytes 4-7/8' } : {}) },
      });
    });
    assert.equal(response.status, partial ? 206 : 200);
    assert.equal(attempts, validator === '"00000000000000000000000000000000"' ? 2 : 1);
    assert.equal(response.headers.get('etag'), etag);
    assert.equal((await response.arrayBuffer()).byteLength, partial ? 4 : 8);
  }
});

test('an unreachable proxy refreshes metadata before offering the authorized direct download', async () => {
  const env = testEnv();
  const { stub } = upstreamStub();
  const failing = async (url, init) => {
    if (String(url).includes('cdn.picoxr.com')) return new Response('gone', { status: 404 });
    return stub(url, init);
  };
  try {
    await withFetch(failing, async () => {
      const cookie = await signIn(env);
      const response = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(response.status, 302);
      assert.equal(response.headers.get('x-apk-recovery'), 'direct_download');
      assert.match(response.headers.get('location'), /^https:\/\/cdn\.picoxr\.com\//);
    });
  } finally { env.DB.close(); }
});


test('expired APK links recover with fresh metadata without exposing a proxy error', async () => {
  const env = testEnv();
  const { stub, calls } = upstreamStub();
  let reads = 0;
  const refresh = async (url, init) => {
    if (String(url).includes('/api/app/v1/download/info')) {
      reads++;
      const result = await stub(url, init);
      if (reads > 1) return new Response((await result.text()).replace('vrchat.apk', 'fresh.apk'));
      return result;
    }
    if (String(url).endsWith('/vrchat.apk')) return new Response('expired', { status: 403 });
    return stub(url, init);
  };
  try {
    await withFetch(refresh, async () => {
      const cookie = await signIn(env);
      const response = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(response.status, 200);
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), APK_BYTES);
      assert.equal(reads, 2);
      assert.ok(calls.some(call => call.url.endsWith('/fresh.apk')));
    });
  } finally { env.DB.close(); }
});

test('ownership lost during link refresh never falls back to an old direct URL', async () => {
  const env = testEnv();
  const { stub, state } = upstreamStub();
  const revoked = async (url, init) => {
    if (String(url).includes('cdn.picoxr.com')) {
      state.entitlement = 0; state.price = '9.99';
      return new Response('revoked', { status: 403 });
    }
    return stub(url, init);
  };
  try {
    await withFetch(revoked, async () => {
      const cookie = await signIn(env);
      const response = await worker.fetch(request(`/api/download?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(response.status, 402);
      assert.equal((await response.json()).error, 'entitlement_required');
      assert.equal(response.headers.get('location'), null);
    });
  } finally { env.DB.close(); }
});


test('support probes request one byte, cancel even an ignored range, and exclude private URLs', async () => {
  const env = testEnv();
  const { stub } = upstreamStub();
  let cancelled = false, probes = 0;
  const probe = async (url, init) => {
    if (String(url).includes('cdn.picoxr.com')) {
      probes++;
      assert.equal(new Headers(init.headers).get('range'), 'bytes=0-0');
      return new Response(new ReadableStream({ cancel() { cancelled = true; } }), {
        headers: { 'Content-Length': '1000000000' },
      });
    }
    return stub(url, init);
  };
  try {
    await withFetch(probe, async () => {
      const cookie = await signIn(env);
      const response = await worker.fetch(request(`/api/download/diagnostics?itemId=${PICO_ITEM_ID}`, { headers: { cookie } }), env);
      assert.equal(response.status, 200);
      const text = await response.text();
      const report = JSON.parse(text);
      assert.equal(report.response.contentLength, '1000000000');
      assert.equal(report.events[0].httpStatus, 200);
      assert.equal(cancelled, true);
      assert.equal(probes, 1);
      assert.doesNotMatch(text, /cdn.picoxr|token|sid=|email/);
    });
  } finally { env.DB.close(); }
});

function searchStub() {
  const payload = JSON.stringify({
    code: 0,
    data: {
      search_list: [{
        has_more: false,
        items: [
          { item_id: '7000000000000000001', package_name: 'com.example.free', name: 'Free App', version_code: 1, price: '0', cover: { square: '' }, score: 4.8, detail: { app_genres: '工具', app_update_time: 1700000000 } },
          { item_id: '7000000000000000002', package_name: 'com.example.paid', name: 'Paid App', version_code: 2, price: '68.00', cover: { square: '' } },
          { item_id: '7000000000000000003', package_name: 'com.example.alsofree', name: 'Also Free', version_code: 1, price: '0.00', cover: { square: '' } },
          { item_id: '7000000000000000004', package_name: 'com.example.unknown', name: 'Unknown Price', version_code: 1, price: '', cover: { square: '' } },
          { item_id: '7000000000000000005', package_name: 'com.example.invalid', name: 'Invalid Price', version_code: 1, price: 'unknown', cover: { square: '' } },
          { item_id: '7000000000000000006', package_name: 'com.example.negative', name: 'Negative Price', version_code: 1, price: '-1', cover: { square: '' } },
        ],
      }],
    },
  });
  return async url => (String(url).includes('/api/app/v2/search/aggregation')
    ? new Response(payload)
    : new Response('{"code":0,"data":{"search_list":[]}}'));
}

test('search returns every app without a price filter', async () => {
  const env = testEnv();
  try {
    await withFetch(searchStub(), async () => {
      const response = await worker.fetch(request('/api/search?region=cn&q=demo'), env);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.deepEqual(body.items.map(item => item.packageName),
        ['com.example.free', 'com.example.paid', 'com.example.alsofree',
          'com.example.unknown', 'com.example.invalid', 'com.example.negative']);
    });
  } finally { env.DB.close(); }
});

test('search carries category, rating and update metadata for client-side filters', async () => {
  const env = testEnv();
  try {
    await withFetch(searchStub(), async () => {
      const body = await (await worker.fetch(request('/api/search?region=cn&q=demo'), env)).json();
      const item = body.items.find(entry => entry.itemId === '7000000000000000001');
      assert.equal(item.genres, '工具');
      assert.equal(item.score, 4.8);
      assert.equal(item.updatedAt, 1700000000);
    });
  } finally { env.DB.close(); }
});

test('search price=free keeps only zero-priced apps and price=paid only positive prices', async () => {
  const env = testEnv();
  try {
    await withFetch(searchStub(), async () => {
      const free = await (await worker.fetch(request('/api/search?region=cn&q=demo&price=free'), env)).json();
      assert.deepEqual(free.items.map(item => item.packageName),
        ['com.example.free', 'com.example.alsofree']);
      const paid = await (await worker.fetch(request('/api/search?region=global&q=demo&price=paid'), env)).json();
      assert.deepEqual(paid.items.map(item => item.packageName), ['com.example.paid']);
    });
  } finally { env.DB.close(); }
});

test('search rejects an unknown price filter with 400', async () => {
  const env = testEnv();
  try {
    await withFetch(searchStub(), async () => {
      const response = await worker.fetch(request('/api/search?region=cn&q=demo&price=bargain'), env);
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error, 'invalid_price_filter');
    });
  } finally { env.DB.close(); }
});

test('official-window login routes are local-only on the hosted worker', async () => {
  const env = testEnv();
  try {
    for (const [path, init] of [
      ['/api/local/browser-login/start', { method: 'POST' }],
      ['/api/local/browser-login/status?jobId=x', { method: 'GET' }],
    ]) {
      const response = await worker.fetch(request(path, init), env);
      assert.equal(response.status, 501);
      const payload = await response.json();
      assert.equal(payload.error, 'browser_login_local_only');
    }
  } finally { env.DB.close(); }
});

test('support probes cannot claim apps or inspect an unauthorized account download', async () => {
  const env = testEnv();
  const { stub, calls } = upstreamStub({ entitlement: 0 });
  try {
    await withFetch(stub, async () => {
      const path = `/api/download/diagnostics?itemId=${PICO_ITEM_ID}`;
      assert.equal((await worker.fetch(request(path), env)).status, 401);
      const cookie = await signIn(env);
      assert.equal((await worker.fetch(request(path, { headers: { cookie } }), env)).status, 402);
      assert.equal(calls.some(call => call.url.includes('cdn.picoxr') || call.url.includes('/item/price')), false);
    });
  } finally { env.DB.close(); }
});

test('standalone pages are routed through the worker for language query redirects', async () => {
  const rawConfig = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')
    .replace(/^\s*\/\/.*$/gm, '');
  const wrangler = JSON.parse(rawConfig);
  const workerRoutes = new Set(wrangler.assets?.run_worker_first ?? []);
  for (const pattern of ['/search/*', '/en/search/*', '/all-apps/*', '/en/all-apps/*', '/favorites/*', '/en/favorites/*', '/app/*', '/en/app/*']) {
    assert.ok(workerRoutes.has(pattern), `run_worker_first missing ${pattern}`);
  }
  const env = testEnv();
  try {
    for (const path of ['/search/', '/all-apps/', '/favorites/', '/app/']) {
      const toEn = await worker.fetch(request(`${path}?lang=en&region=cn`), env);
      assert.equal(toEn.status, 301);
      assert.equal(toEn.headers.get('location'), `https://example.test/en${path}?region=cn`);
      const toZh = await worker.fetch(request(`/en${path}?lang=zh-CN&region=cn`), env);
      assert.equal(toZh.status, 301);
      assert.equal(toZh.headers.get('location'), `https://example.test${path}?region=cn`);
    }
  } finally { env.DB.close(); }
});
