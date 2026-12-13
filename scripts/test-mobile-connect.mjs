import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const server = await createServer({ server: { host: '127.0.0.1', port: 4199 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ headless: true });
try {
  await mkdir('docs/evidence', { recursive: true });
  await mkdir('.test-temp', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let opens = 0, polls = 0;
  const session = { id: 'test-session', code: '123456', state: 'pending', expiresAt: new Date(Date.now()+120000).toISOString(), secondsRemaining: 120, claim: null, hostConfirmed: false, clientConfirmed: false, url: 'sakhi://pair?h=192.0.2.18&p=3008&c=123456&k=synthetic-public-key', addresses: ['192.0.2.18'], network: { reach: 'lan', vpn: null } };
  await page.route('**/api/connect/pair/session**', route => {
    if (route.request().method() === 'POST') { opens++; return route.fulfill({ json: { session } }); }
    polls++;
    return route.fulfill({ json: { session: { ...session, secondsRemaining: 120 - polls } } });
  });
  await page.goto('http://127.0.0.1:4199/scripts/connect-qa.html?mode=qr');
  await page.locator('.sc-qr svg').waitFor();
  const original = await page.locator('.sc-qr').innerHTML();
  await page.waitForTimeout(3500);
  assert.equal(opens, 1, 'StrictMode must not generate a second pairing code');
  assert.ok(polls >= 3);
  assert.equal(await page.locator('.sc-qr').innerHTML(), original, 'QR stays unchanged while countdown and network address change');
  await page.screenshot({ path: 'docs/evidence/connectivity-qr-1920x1080.png', animations: 'disabled', mask: [page.locator('.sc-qr'), page.locator('.sc-code')], maskColor: '#242424' });
  console.log('PASS: one pairing session and stable QR across countdown polling');

  const pairing = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true });
  pairing.on('pageerror', error => errors.push(error.message));
  let proof;
  const requests = [];
  const claimed = { ...session, state: 'claimed', claim: { name: 'QA phone', platform: 'Mobile', kind: 'mobile' } };
  await pairing.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const step = url.pathname.split('/').at(-1);
    if (!['claim', 'confirm', 'status', 'collect'].includes(step)) return route.fulfill({ json: {} });
    const body = route.request().postDataJSON();
    requests.push(step);
    assert.equal(url.search, '');
    if (step === 'claim') {
      assert.ok(/^[a-f0-9]{64}$/.test(body.proof));
      assert.equal(body.name, 'QA phone');
      proof = body.proof;
      return route.fulfill({ json: { session: claimed, desktop: { name: 'QA Desktop', platform: 'Windows' } } });
    }
    assert.ok(body.proof === proof, 'The phone uses one proof for the full pairing exchange');
    if (step === 'collect') return route.fulfill({ json: { token: 'fixture-device-token', device: { id: 'phone-new', ...claimed.claim } } });
    return route.fulfill({ json: { session: { ...claimed, state: 'confirmed', hostConfirmed: true, clientConfirmed: true } } });
  });
  await pairing.goto('http://127.0.0.1:4199/scripts/connect-qa.html?mode=mobile');
  await pairing.getByPlaceholder('000000').fill('123456');
  await pairing.getByLabel('Phone name').fill('QA phone');
  await pairing.getByRole('button', { name: 'Continue' }).click();
  await pairing.getByRole('button', { name: 'Connect', exact: true }).click();
  await pairing.getByRole('heading', { name: 'Connected', exact: true }).waitFor();
  assert.deepEqual(requests, ['claim', 'confirm', 'status', 'collect']);
  await pairing.close();
  console.log('PASS: mobile keeps claimant proof in request bodies through confirmation and collection');

  const phone = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true });
  phone.on('pageerror', error => errors.push(error.message));
  await phone.addInitScript(() => {
    localStorage.setItem('sakhi.device.token', 'test-token');
    localStorage.setItem('sakhi.device.identity', JSON.stringify({ id: 'phone-a', name: 'Phone', kind: 'mobile', platform: 'Android' }));
    window.qaStreams = [];
    class Stream {
      constructor(url) { this.url = url; window.qaStreams.push(this); setTimeout(() => this.onopen?.(), 30); }
      close() { this.closed = true; }
      emit(event) { if (!this.closed) this.onmessage?.({ data: JSON.stringify(event) }); }
    }
    window.EventSource = Stream;
  });
  const desktop = { id: 'desktop', name: 'Laptop', kind: 'desktop', online: true };
  let chats = 0;
  await phone.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/chat')) {
      chats++;
      const { turnId } = route.request().postDataJSON();
      const channel = `mobile:phone-a:${turnId}`;
      const ready = await phone.evaluate(() => window.qaStreams.some(s => s.url.includes('/api/connect/chat/stream') && s.onopen === null));
      assert.ok(ready, 'chat must wait for SSE open');
      await route.fulfill({ status: 202, json: { accepted: true, channel } });
      await phone.evaluate(({ channel }) => {
        const stream = window.qaStreams.find(s => s.url.includes('/api/connect/chat/stream') && !s.closed);
        stream.emit({ type: 'response.chunk', channel: 'main', payload: { text: 'Unrelated desktop answer' } });
        stream.emit({ type: 'conversation.started', channel, payload: { conversationId: 'conversation-a' } });
        stream.emit({ type: 'response.chunk', channel, payload: { text: 'Desktop task completed.' } });
        stream.emit({ type: 'response.completed', channel, payload: {} });
      }, { channel });
      return;
    }
    let body = {};
    if (url.pathname.endsWith('/command')) body = { outcomes: [], changed: false, conversational: true, reply: '' };
    if (url.pathname.endsWith('/workspace')) body = { projects: [], tasks: [], notes: [], events: [], seq: 0 };
    if (url.pathname.endsWith('/actions')) body = { actions: [], pending: 0 };
    if (url.pathname.endsWith('/devices')) body = { devices: [desktop], scopes: [] };
    if (url.pathname.endsWith('/devices/me')) body = { desktop, addresses: [] };
    if (url.pathname.endsWith('/access-requests')) body = { requests: [], canApprove: false, minutes: 30 };
    if (url.pathname.endsWith('/sync')) body = { records: [], head: 0 };
    if (url.pathname.includes('/media')) body = { active: false };
    await route.fulfill({ json: body });
  });
  await phone.goto('http://127.0.0.1:4199/scripts/connect-qa.html?mode=mobile');
  await phone.locator('.mb-tabs').waitFor({ state: 'attached', timeout: 8000 }).catch(error => {
    assert.deepEqual(errors, []);
    throw error;
  });
  assert.equal(await phone.locator('text=Scan the QR code').count(), 0, 'saved pairing bypasses onboarding');
  const composer = phone.locator('.mb-composer textarea, .mb-composer input');
  await composer.fill('Please do a desktop task');
  await composer.press('Enter');
  await phone.getByText('Desktop task completed.', { exact: true }).waitFor();
  assert.equal(chats, 1);
  assert.equal(await phone.getByText('Unrelated desktop answer').count(), 0);
  await phone.screenshot({ path: '.test-temp/connectivity-mobile.png' });
  await phone.reload();
  await phone.locator('.mb-tabs').waitFor({ state: 'attached' });
  assert.equal(await phone.locator('text=Scan the QR code').count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS: saved pairing survives reload; chat waits for SSE and ignores other conversations; no browser errors');
} finally { await browser.close(); await server.close(); }
