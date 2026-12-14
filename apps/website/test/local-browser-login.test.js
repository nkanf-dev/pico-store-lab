import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  CN_ACCOUNT_INFO_URL,
  CN_LOGIN_START_URL,
  CdpSession,
  canonicalDomain,
  domainOk,
  findBrowser,
  hasSessionCookie,
  pickSessionCookies,
} from '../src/local-browser-login.js';

test('official SSO and account-info endpoints target the China web/Matrix hosts', () => {
  assert.match(CN_LOGIN_START_URL, /^https:\/\/sso\.picoxr\.com\/passport\/\?/);
  assert.match(CN_LOGIN_START_URL, /aid=264297/);
  assert.match(CN_LOGIN_START_URL, /account_sdk_source=sso/);
  assert.match(CN_LOGIN_START_URL, /language=zh/);
  assert.match(CN_ACCOUNT_INFO_URL, /^https:\/\/matrix-cn\.picovr\.com\/passport\/account\/info\/v2\//);
  assert.match(CN_ACCOUNT_INFO_URL, /aid=305817/);
});

test('canonicalDomain strips leading/trailing dots and lower-cases', () => {
  assert.equal(canonicalDomain('.PICOXR.com.'), 'picoxr.com');
  assert.equal(canonicalDomain('sso.picoxr.com'), 'sso.picoxr.com');
});

test('domainOk accepts official roots and subdomains but rejects look-alikes', () => {
  for (const domain of ['picoxr.com', '.picoxr.com', 'sso.picoxr.com', 'picovr.com', '.picovr.com', 'matrix-cn.picovr.com']) {
    assert.equal(domainOk(domain), true, domain);
  }
  for (const domain of ['evil.com', 'notpicoxr.com', 'picoxr.com.evil.com', 'apicoxr.com', '']) {
    assert.equal(domainOk(domain), false, domain);
  }
});

test('hasSessionCookie only recognizes session cookies on official domains', () => {
  assert.equal(hasSessionCookie([{ name: 'sessionid', value: 'a', domain: '.picoxr.com' }]), true);
  assert.equal(hasSessionCookie([{ name: 'sessionid', value: 'a', domain: '.picovr.com' }]), true);
  assert.equal(hasSessionCookie([{ name: 'sessionid', value: 'a', domain: 'evil.com' }]), false);
  assert.equal(hasSessionCookie([{ name: 'other', value: 'a', domain: '.picoxr.com' }]), false);
  assert.equal(hasSessionCookie([{ name: 'sessionid', value: '', domain: '.picoxr.com' }]), false);
});

test('pickSessionCookies keeps session cookies and prefers the picoxr.com domain', () => {
  const cookies = [
    { name: 'sessionid', value: 'global-value', domain: '.picovr.com' },
    { name: 'sessionid', value: 'cn-value', domain: '.picoxr.com' },
    { name: 'sessionid_ss', value: 'cn-ss', domain: 'sso.picoxr.com' },
    { name: 'sid_tt', value: 'cn-tt', domain: '.picoxr.com' },
    { name: 'sid_guard', value: 'guard', domain: '.picoxr.com' },
    { name: 'evil', value: 'x', domain: 'evil.com' },
    { name: 'sessionid', value: 'attacker', domain: 'picoxr.com.evil.com' },
  ];
  assert.deepEqual(pickSessionCookies(cookies), {
    sessionid: 'cn-value',
    sessionid_ss: 'cn-ss',
    sid_tt: 'cn-tt',
    sid_guard: 'guard',
  });
});

test('CDP connect and command calls reject instead of hanging', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  class SilentWebSocket {
    addEventListener() {}
    removeEventListener() {}
    send() {}
    close() {}
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket');
  Object.defineProperty(globalThis, 'WebSocket', { configurable: true, writable: true, value: SilentWebSocket });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'WebSocket', original);
    else delete globalThis.WebSocket;
  });

  const connecting = new CdpSession('ws://127.0.0.1/silent');
  const connect = assert.rejects(connecting.connect(), error => error.code === 'cdp_timeout');
  t.mock.timers.tick(10_000);
  await connect;

  const calling = new CdpSession('ws://127.0.0.1/silent');
  calling.ws = new SilentWebSocket();
  const call = assert.rejects(calling.call('Network.getAllCookies'), error => error.code === 'cdp_timeout');
  t.mock.timers.tick(10_000);
  await call;
});

test('findBrowser checks the 32-bit Program Files (x86) for Edge on Windows', t => {
  if (process.platform !== 'win32') { t.skip('Windows-only Program Files (x86) discovery'); return; }
  const root = mkdtempSync(join(tmpdir(), 'pico-browser-'));
  const pf86 = join(root, 'PF86');
  const edge = join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe');
  mkdirSync(join(pf86, 'Microsoft', 'Edge', 'Application'), { recursive: true });
  writeFileSync(edge, 'dummy');
  const saved = {
    PROGRAMFILES: process.env.PROGRAMFILES,
    // eslint-disable-next-line dot-notation
    PF86: process.env['ProgramFiles(x86)'],
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    PICO_BROWSER_PATH: process.env.PICO_BROWSER_PATH,
    PATH: process.env.PATH,
  };
  process.env.PROGRAMFILES = join(root, 'PF');
  process.env['ProgramFiles(x86)'] = pf86;
  process.env.LOCALAPPDATA = join(root, 'LocalApp');
  process.env.PICO_BROWSER_PATH = '';
  process.env.PATH = '';
  try {
    assert.equal(findBrowser(), edge);
  } finally {
    process.env.PROGRAMFILES = saved.PROGRAMFILES;
    process.env['ProgramFiles(x86)'] = saved.PF86;
    process.env.LOCALAPPDATA = saved.LOCALAPPDATA;
    process.env.PICO_BROWSER_PATH = saved.PICO_BROWSER_PATH;
    process.env.PATH = saved.PATH;
  }
});
