import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const { createServer } = await import('vite');
const server = process.env.SAKHI_WIDGET_URL ? null : await createServer({ mode: 'browser-preview', server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
await server?.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('https://lrclib.net/**', route => route.fulfill({ json: [] }));
  await page.goto(process.env.SAKHI_WIDGET_URL || server.resolvedUrls.local[0] + 'widget.html');
  await page.waitForFunction(() => window.__sakhiGo);
  await page.evaluate(() => {
    window.chatQa = { requests: [], turns: [] };
    window.sakhi.ai.ask = request => {
      window.chatQa.requests.push(request);
      const turn = {};
      window.chatQa.turns.push(turn);
      const stream = {
        onPhase(fn) { turn.phase = fn; return stream; },
        onPermission(fn) { turn.permission = fn; return stream; },
        onToken(fn) { turn.token = fn; return stream; },
        onDone(fn) { turn.done = fn; return stream; },
        onError(fn) { turn.error = fn; return stream; },
        cancel() { turn.cancelled = true; },
      };
      return stream;
    };
    window.__sakhiGo('chat', { source: 'inline-chat', immediate: true });
  });

  const chat = page.getByRole('dialog', { name: 'Sakhi Chat' });
  const input = chat.getByRole('textbox', { name: 'Message' });
  const send = async message => {
    await input.fill(message);
    await input.press('Enter');
  };

  await send('Explain this');
  await page.waitForFunction(() => window.chatQa.turns.length === 1);
  assert.equal(await page.evaluate(() => window.chatQa.requests[0].context.attachScreen), false);
  await page.evaluate(() => window.chatQa.turns[0].token('Partial answer'));
  await chat.getByText('Partial answer').waitFor();
  await chat.getByRole('button', { name: 'Stop generating' }).click();
  await page.evaluate(() => window.chatQa.turns[0].done('Stale answer'));
  assert.equal(await page.evaluate(() => window.chatQa.turns[0].cancelled), true);
  assert.equal(await chat.getByText('Stale answer').count(), 0);

  await send('What is next?');
  await page.waitForFunction(() => window.chatQa.turns.length === 2);
  await page.evaluate(() => window.chatQa.turns[1].error({ code: 'NO_KEY', message: 'Set up a model first.' }));
  await chat.getByText('Set up a model first.').waitFor();
  await chat.getByRole('button', { name: 'Retry', exact: true }).last().click();
  await page.waitForFunction(() => window.chatQa.turns.length === 3);
  assert.equal(await chat.getByText('Partial answer').count(), 1);
  await page.evaluate(() => window.chatQa.turns[2].done('**Ready to continue.**'));
  await chat.locator('strong').filter({ hasText: 'Ready to continue.' }).waitFor();

  await chat.getByRole('button', { name: 'Add attachment' }).click();
  await chat.getByRole('button', { name: 'Include screen' }).click();
  await send('What is on the display?');
  await page.waitForFunction(() => window.chatQa.turns.length === 4);
  assert.equal(await page.evaluate(() => window.chatQa.requests[3].context.attachScreen), true);
  await page.evaluate(() => window.chatQa.turns[3].done('Screen reply complete.\n\n```chartjs\n{"type":"bar","title":"Weekly totals","data":{"labels":["Mon","Tue"],"datasets":[{"label":"Tasks","data":[2,4]}]}}\n```'));
  await chat.getByText('Screen reply complete.').waitFor();

  const chart = chat.locator('sakhi-chat-chart');
  await chart.getByRole('img', { name: 'Weekly totals' }).waitFor();
  await chart.getByText('View data').click();
  await chart.getByRole('cell', { name: '4', exact: true }).waitFor();
  await chart.getByText('View data').click();
  await mkdir('.test-temp', { recursive: true });
  await page.screenshot({ path: '.test-temp/stabilization-chat-1920x1080.png', animations: 'disabled' });

  await page.evaluate(() => window.__sakhiGo('music', { immediate: true }));
  const shell = page.locator('#island-shell');
  const player = shell.locator('#coverflow-widget');
  await player.waitFor();
  assert.equal(await shell.evaluate(el => el.getBoundingClientRect().width), 460);
  const seek = player.getByRole('slider', { name: 'Seek track' });
  await seek.focus();
  await seek.press('End');
  assert.equal(await seek.getAttribute('aria-valuenow'), await seek.getAttribute('aria-valuemax'));
  assert.equal(await player.locator('.cf-track-strip').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await seek.blur();
  await page.screenshot({ path: '.test-temp/stabilization-music-1920x1080.png', animations: 'disabled' });
  await player.getByRole('button', { name: 'Back to Home' }).click();
  await page.locator('#island-shell[data-page^="home"]').waitFor();
  await page.screenshot({ path: '.test-temp/stabilization-home-1920x1080.png', animations: 'disabled' });

  await shell.getByRole('button', { name: 'Settings', exact: true }).click();
  await shell.locator('#settings-v7-root').waitFor();
  await shell.getByRole('button', { name: 'Sakhi AI', exact: true }).click();
  const provider = shell.getByRole('button', { name: 'Provider', exact: true });
  await provider.click();
  const options = shell.getByRole('listbox').getByRole('option');
  assert.ok(await options.count() >= 7);
  const aligned = await page.evaluate(() => {
    const trigger = document.querySelector('#settings-provider-select button').getBoundingClientRect();
    const menu = document.querySelector('#settings-provider-select [role=listbox]').getBoundingClientRect();
    return Math.abs(trigger.left - menu.left) < 2 && Math.abs(trigger.width - menu.width) < 2;
  });
  assert.ok(aligned, 'Provider menu aligns with its trigger');
  await page.screenshot({ path: '.test-temp/review-provider-menu-1920x1080.png', animations: 'disabled' });
  await provider.press('Escape');
  assert.equal(await provider.getAttribute('aria-expanded'), 'false');
  await provider.click();
  await shell.locator('#settings-provider-select [data-value=openrouter]').click();
  await shell.locator('.settings-model-options label').first().waitFor();
  await page.screenshot({ path: '.test-temp/review-openrouter-cards-1920x1080.png', animations: 'disabled' });
  await shell.getByRole('button', { name: 'Back to Home', exact: true }).click();
  await page.locator('#island-shell[data-page^="home"]').waitFor();
  await shell.getByRole('button', { name: 'Settings', exact: true }).click();
  await shell.locator('#settings-v7-root').waitFor();
  await page.mouse.click(1500, 500);
  await page.locator('#island-shell:is([data-page="idle"], [data-page="now-playing"])').waitFor();
  await page.evaluate(() => window.__sakhiGo('home', { immediate: true }));
  await page.evaluate(() => {
    const original = window.sakhi.actions.run.bind(window.sakhi.actions);
    window.sakhi.actions.run = (action, ...args) => ['screenshot', 'record-screen'].includes(action)
      ? Promise.resolve({ ok: false, error: 'Capture fixture refused access.' })
      : original(action, ...args);
  });
  await shell.getByRole('button', { name: 'Screenshot', exact: true }).click();
  await shell.getByText('Screenshot failed', { exact: true }).waitFor();
  await shell.getByRole('button', { name: 'Record screen', exact: true }).click();
  await shell.getByText('Screen recorder', { exact: true }).waitFor();
  assert.match(await shell.getAttribute('data-page'), /^home/);
  await shell.getByRole('button', { name: 'Clipboard', exact: true }).click();
  const clipboard = shell.getByRole('region', { name: 'Clipboard History' });
  await clipboard.getByPlaceholder('Search copied text, links, or code...').fill('spring');
  await clipboard.getByText(/function spring/).waitFor();
  await clipboard.getByRole('button', { name: 'Pin', exact: true }).click();
  await clipboard.getByRole('button', { name: 'Unpin', exact: true }).waitFor();
  await clipboard.getByRole('button', { name: 'Back to Home' }).click();

  await shell.locator('#wide-clock-trigger').click();
  const focus = shell.getByRole('region', { name: 'Focus Timer' });
  await focus.getByRole('button', { name: 'Start', exact: true }).click();
  await focus.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.evaluate(() => window.__sakhiGo('home', { immediate: true }));
  await shell.locator('#wide-calendar-trigger').click();
  await shell.getByRole('region', { name: 'Calendar and To-Do List' }).waitFor();

  const dataTransfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['Fixture content.'], 'local-notes.txt', { type: 'text/plain' }));
    return transfer;
  });
  await shell.dispatchEvent('drop', { dataTransfer });
  await shell.getByText('local-notes.txt', { exact: true }).waitFor();
  await shell.getByRole('button', { name: 'Extract', exact: true }).click();
  await shell.locator('#drop-preview-text').filter({ hasText: /Executive Summary/ }).waitFor();
  await page.screenshot({ path: '.test-temp/pdf-reader-1920x1080.png', animations: 'disabled' });
  await shell.getByRole('button', { name: 'Add to file tray' }).click();
  const tray = shell.getByRole('region', { name: 'File tray' });
  await tray.getByRole('button', { name: 'local-notes.txt', exact: true }).waitFor();
  await tray.getByRole('button', { name: 'Remove local-notes.txt' }).click();
  await tray.getByText('Drop files here').waitFor();
  await page.evaluate(async () => {
    const wispr = await import('/src/widget/wispr-flow.js');
    wispr.toggleWisprOpen(true);
  });
  await page.locator('#wispr-sidebar').hover();
  await page.getByRole('button', { name: 'Mode', exact: true }).click();
  const wispr = page.getByRole('dialog', { name: 'Dictated text and notes' });
  assert.equal(await wispr.locator('#wispr-language').isVisible(), false);
  assert.deepEqual(await wispr.locator('#wispr-panel-text .wispr-popup-actions button:visible').allTextContents(), [' Copy']);
  assert.equal(await wispr.locator('#wispr-format').evaluate(el => el.open), true);
  await wispr.getByRole('button', {name: 'Code', exact: true}).click();
  await wispr.locator('#wispr-language summary').waitFor();
  await wispr.getByRole('tab', { name: 'Dictation' }).press('ArrowRight');
  await wispr.getByRole('textbox', { name: 'Captured notes' }).waitFor();
  await wispr.getByRole('button', {name: 'Expand notes'}).click();
  assert.ok((await wispr.boundingBox()).width > 1000);
  await wispr.getByRole('button', {name: 'Restore size'}).click();
  await wispr.getByRole('tab', { name: 'Notes' }).press('Home');
  await wispr.getByRole('textbox', { name: 'Spoken text' }).fill('Review the project changes.');
  await page.screenshot({ path: '.test-temp/stabilization-wispr-1920x1080.png', animations: 'disabled' });
  await wispr.getByRole('button', { name: 'Close panel' }).click();
  const cancelledNotes = await page.evaluate(async () => {
    const flow = await import('/src/widget/wispr-flow.js');
    let grant;
    let stopped = 0;
    navigator.mediaDevices.getDisplayMedia = () => new Promise(resolve => { grant = resolve; });
    const pending = flow.startNoteTaking();
    flow.toggleWisprOpen(false);
    grant({ getTracks: () => [{ stop: () => { stopped++; } }] });
    await pending;
    return { stopped, recording: flow.getWisprState().notesListening };
  });
  assert.deepEqual(cancelledNotes, { stopped: 1, recording: false });
  const appCharts = await page.evaluate(async () => {
    const { checkAppCharts } = await import('/scripts/qa-chat-charts.jsx');
    return checkAppCharts();
  });
  assert.deepEqual(appCharts, [4, 'invalid config']);
  assert.deepEqual(errors, []);
  console.log('PASS: chat, chart rendering and accessible data, cover-flow music and keyboard seek, Home, Settings, clipboard search and pin, Focus, Calendar, file drop, local extraction and Tray');
} finally {
  await browser.close();
  await server?.close();
}
