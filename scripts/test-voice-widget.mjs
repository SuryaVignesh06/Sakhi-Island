import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const server = await createServer({ server: { host: '127.0.0.1', port: 4201 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.SAKHI_TEST_BROWSER,
  headless: true,
  args: ['--no-proxy-server', '--autoplay-policy=no-user-gesture-required'],
});
const errors = [];
const pageForWake = async (text, delayed = false) => {
  const page = await browser.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/speech/preload', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/stt?**', async route => {
    const pcm = new Float32Array(route.request().postDataBuffer().buffer.slice(
      route.request().postDataBuffer().byteOffset,
      route.request().postDataBuffer().byteOffset + route.request().postDataBuffer().byteLength));
    assert.ok(pcm.length >= 6400 && pcm.length <= 32000);
    assert.ok(pcm.some(value => Math.abs(value) > 0.01), 'AudioWorklet delivers real PCM');
    if (delayed) { page.pendingStt = route; return; }
    await route.fulfill({ json: { text, engine: 'moonshine' } });
  });
  await page.goto('http://127.0.0.1:4201/scripts/voice-widget-qa.html');
  return page;
};
try {
  for (const [name, expected] of [
    ['Saki', ''],
    ['Hey Saki, open Chrome', 'open Chrome'],
    ['Hey ChatGPT', 'Hey ChatGPT'],
    ['Vision, are you there?', 'Vision, are you there?'],
  ]) {
    const page = await pageForWake(name);
    await page.waitForFunction(() => window.qa.wakes.length === 1);
    assert.equal(await page.evaluate(() => window.qa.wakes[0]), expected);
    assert.equal(await page.evaluate(() => window.qa.micRequests), 1, 'StrictMode opens only one mic');
    await page.waitForFunction(() => window.qa.tracks.every(track => track.readyState === 'ended'));
    await page.close();
  }
  console.log('PASS: Sakhi, ChatGPT, and VISION wake addresses with real AudioWorklet PCM and microphone handoff');

  const stale = await pageForWake('Hey Saki', true);
  await stale.waitForFunction(() => window.qa.wake.listening);
  while (!stale.pendingStt) await new Promise(resolve => setTimeout(resolve, 50));
  await stale.evaluate(() => window.qa.enable(false));
  await stale.pendingStt.fulfill({ json: { text: 'Hey Saki', engine: 'moonshine' } }).catch(() => {});
  await stale.waitForTimeout(300);
  assert.equal(await stale.evaluate(() => window.qa.wakes.length), 0, 'Disabled listener rejects stale recognition');
  assert.ok(await stale.evaluate(() => window.qa.tracks.every(track => track.readyState === 'ended')));
  await stale.close();
  console.log('PASS: disabling wake word aborts recognition and releases microphone');

  const call = await browser.newPage();
  call.on('pageerror', error => errors.push(error.message));
  let finalRoute;
  await call.route('**/api/stt?**', route => { finalRoute = route; });
  await call.goto('http://127.0.0.1:4201/scripts/voice-widget-qa.html?call');
  await call.waitForFunction(() => window.qa.call.hearing);
  await call.waitForTimeout(500);
  assert.equal(await call.evaluate(() => window.qa.call.finishNow()), true);
  while (!finalRoute) await new Promise(resolve => setTimeout(resolve, 50));
  await call.evaluate(() => window.qa.endCall());
  await call.waitForFunction(() => window.qa.tracks.every(track => track.readyState === 'ended'));
  await finalRoute.fulfill({ json: { text: 'open Chrome', engine: 'moonshine' } }).catch(() => {});
  await call.waitForTimeout(250);
  assert.equal(await call.evaluate(() => window.qa.wakes.length), 0, 'Stopping discards an in-flight command');
  await call.close();
  console.log('PASS: ending a voice call closes capture immediately and rejects late commands');

  const pending = await browser.newPage();
  await pending.route('**/api/speech/preload', route => route.fulfill({ json: { ok: true } }));
  await pending.goto('http://127.0.0.1:4201/scripts/voice-widget-qa.html');
  await pending.waitForFunction(() => window.qa.wake.listening);
  await pending.evaluate(() => { window.qa.enable(false); });
  await pending.waitForTimeout(50);
  await pending.evaluate(() => { window.qa.deferMic = true; window.qa.enable(true); });
  await pending.waitForFunction(() => window.qa.pending.length === 1);
  await pending.evaluate(() => window.qa.enable(false));
  await pending.waitForTimeout(50);
  await pending.evaluate(() => window.qa.pending[0]());
  await pending.waitForFunction(() => window.qa.tracks.every(track => track.readyState === 'ended'));
  assert.equal(await pending.evaluate(() => window.qa.wake.listening), false);
  await pending.close();
  console.log('PASS: cancelling pending microphone permission cannot reopen capture');

  const speech = await browser.newPage();
  await speech.route('**/api/speech/preload', route => route.fulfill({ status: 503, json: { error: 'starting' } }));
  await speech.goto('http://127.0.0.1:4201/scripts/voice-widget-qa.html');
  await speech.waitForFunction(() => window.qa.wake.error);
  assert.equal(await speech.evaluate(() => window.qa.micRequests), 0, 'Backend outage must not reopen microphone');
  await speech.evaluate(async () => {
    window.qa.enable(false);
    const originalFetch = window.fetch;
    const getVoices = window.speechSynthesis.getVoices;
    window.speechSynthesis.getVoices = () => [{ lang: 'en-US', localService: false }];
    let release;
    let paused = false, played = false;
    window.Audio = class {
      constructor(src) { this.src = src; }
      pause() { paused = true; }
      play() { played = true; return Promise.resolve(); }
    };
    window.fetch = () => new Promise(resolve => { release = () => resolve(new Response(new Blob(['audio']))); });
    const pending = window.qa.speak('delayed synthesis');
    window.qa.stopSpeaking();
    release();
    await pending;
    if (played) throw new Error('Cancelled synthesis resumed playback');
    window.fetch = async () => new Response(new Blob(['audio']));
    const playing = window.qa.speak('playing synthesis');
    await new Promise(resolve => setTimeout(resolve, 30));
    window.qa.stopSpeaking();
    await playing;
    if (!played || !paused) throw new Error('Stop failed to pause current audio');
    window.fetch = originalFetch;
    window.speechSynthesis.getVoices = getVoices;
  });
  await speech.close();
  console.log('PASS: no microphone during backend outage; Stop cancels late TTS and pauses active playback');

  const streaming = await browser.newPage();
  await streaming.route('**/api/speech/preload', route => route.fulfill({ status: 503, json: {} }));
  const requested = [];
  let stalled = false;
  await streaming.route('**/api/tts/stream', async route => {
    requested.push(route.request().postDataJSON().text);
    if (stalled) { stalled = false; return; }
    await route.fulfill({ body: `${JSON.stringify({ pcm: 'AAABAA==', rate: 24000 })}\n` });
  });
  await streaming.goto('http://127.0.0.1:4201/scripts/voice-widget-qa.html');
  await streaming.evaluate(async () => {
    const { forSpeech, takeSentences, VoiceOutput } = await import('/src/voice/output.ts');
    if (forSpeech('## Result\n- The total is 42 [S1].') !== 'Result\nThe total is 42.')
      throw new Error('Speech should read the result without markdown markers or source IDs');
    const partial = takeSentences('The version is 3.');
    if (partial.ready.length || takeSentences(partial.rest + '5 today. ').ready[0] !== 'The version is 3.5 today.')
      throw new Error('A streamed decimal was split in half');
    const complete = 'The report is ready to review, and I added the latest numbers to the first section.';
    const short = takeSentences(complete + ' ', false, true).ready;
    if (short.length !== 2 || short[0].length > 60 || short.join(' ') !== complete)
      throw new Error('The first synthesis chunk should be short even if a full sentence arrives at once');
    window.qa.spoken = [];
    window.qa.fallbackNotices = [];
    window.qa.outputFailures = [];
    window.qa.output = new VoiceOutput({
      onSentence: text => window.qa.spoken.push(text),
      onFallback: reason => window.qa.fallbackNotices.push(reason),
      onError: error => window.qa.outputFailures.push(error.message),
    });
    await window.qa.output.unlock();
    window.qa.output.begin();
    window.qa.output.push('The report is complete and ready to review, you');
  });
  await streaming.waitForFunction(() => window.qa.spoken.length === 1);
  assert.deepEqual(requested, ['The report is complete and ready to review,']);
  await streaming.evaluate(() => {
    window.qa.output.push(' can open it here.');
    window.qa.output.finish();
  });
  await streaming.waitForFunction(() => window.qa.spoken.length === 2);
  assert.equal(requested[1], 'you can open it here.');

  stalled = true;
  await streaming.evaluate(() => {
    window.qa.fallback = [];
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => [{ lang: 'en-US', localService: true }],
      speak(utterance) { window.qa.fallback.push(utterance.text); utterance.onstart(); utterance.onend(); },
      cancel() {},
    } });
    // Native utterances require a real SpeechSynthesisVoice object.
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    window.qa.output.begin();
    window.qa.output.push('The reply was delayed. Here is the next sentence.');
    window.qa.output.finish();
  });
  await streaming.waitForFunction(() => window.qa.fallback.length === 1 && window.qa.spoken.includes('Here is the next sentence.'), undefined, { timeout: 35000 });
  assert.deepEqual(await streaming.evaluate(() => window.qa.fallback), ['The reply was delayed.']);
  assert.equal(await streaming.evaluate(() => window.qa.fallbackNotices.length), 1);
  assert.deepEqual(await streaming.evaluate(() => window.qa.outputFailures), []);
  assert.equal(requested.length, 4, 'The next sentence returns to Kokoro');
  await streaming.close();
  console.log('PASS: first clause plays during streaming, decimals stay intact, and a stalled request uses the local system voice');

  const island = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await island.addInitScript(() => localStorage.setItem('sakhi_island_settings_v5', JSON.stringify({ ttsDtype: 'q8' })));
  await island.route('**/api/**', route => {
    if (!route.request().url().endsWith('/tts/stream')) return route.fulfill({ json: {} });
    return route.fulfill({ body: `${JSON.stringify({ pcm: 'AAABAA==', rate: 24000 })}\n` });
  });
  await island.goto('http://127.0.0.1:4201/widget.html');
  await island.waitForFunction(() => window.__sakhiHandleVoiceTranscript);
  const pitch = await island.evaluate(async () => {
    const { voicePitch } = await import('/src/widget/aurora-wave.js');
    const tone = (hz) => Float32Array.from({ length: 640 }, (_, i) => Math.sin(2 * Math.PI * hz * i / 16000));
    return { low: voicePitch(tone(110), 16000), high: voicePitch(tone(300), 16000), quiet: voicePitch(new Float32Array(640), 16000) };
  });
  assert.ok(pitch.high > pitch.low + 0.35);
  assert.equal(pitch.quiet, null);
  await island.evaluate(() => window.__sakhiSetVoiceBar({ phase: 'listening', active: true }));
  const aurora = island.locator('.vb-aurora-host');
  await aurora.waitFor();
  assert.equal(await island.locator('#voice-bar-orb').count(), 0);
  await island.evaluate(() => {
    for (let i = 0; i < 20; i++) window.__sakhiSetAudioMetrics({ rms: 1, pitch: 0.8 });
  });
  await island.waitForFunction(() => !document.querySelector('#island-shell').dataset.morphing);
  assert.ok(await aurora.evaluate(glow => {
    const pill = glow.closest('#voice-bar').getBoundingClientRect();
    const band = glow.getBoundingClientRect();
    return band.height > 0 && band.height <= Math.min(pill.height * 0.76, 34) + 1 && Math.abs(pill.bottom - band.bottom) <= 2;
  }));
  await island.emulateMedia({ reducedMotion: 'reduce' });
  await island.waitForFunction(() => !document.querySelector('#island-shell').dataset.morphing);
  const reduced = await aurora.screenshot();
  await island.evaluate(() => window.__sakhiSetAudioMetrics({ rms: 0.01, pitch: 0.2 }));
  assert.deepEqual(await aurora.screenshot(), reduced);
  await island.emulateMedia({ reducedMotion: 'no-preference' });

  await island.evaluate(() => {
    const stream = { onPhase(cb) { window.voicePhase = cb; return stream; }, onToken: () => stream, onDone: () => stream, onError: () => stream, cancel() {} };
    window.sakhi = { ...window.sakhi, ai: { ask: () => stream } };
    return window.__sakhiHandleVoiceTranscript('Find an explanation');
  });
  for (const [phase, label] of [['thinking', 'Thinking…'], ['searching', 'Searching…'], ['planning', 'Planning…'], ['executing', 'Working…']]) {
    await island.evaluate(phase => window.voicePhase(phase), phase);
    const bar = island.locator('#voice-bar');
    await island.locator(`#voice-bar[data-phase="${phase}"]`).waitFor();
    assert.ok(!(await bar.innerText()).includes(label));
    assert.equal(await bar.locator('#vb-you-scroll').count(), 0);
  }
  await island.evaluate(() => window.voicePhase('planning'));
  await mkdir('.test-temp', { recursive: true });
  await island.screenshot({ path: '.test-temp/sakhi-aurora-1920x1080.png', animations: 'disabled' });
  await island.evaluate(() => window.__sakhiCancelVoiceCapture());
  console.log('PASS: the Island meter responds to audio, respects reduced motion, and keeps processing phases text-free');
  const wakeResult = await island.evaluate(async () => {
    const { WakeWordEngine } = await import('/src/widget/wake-word.js');
    const originalFetch = window.fetch;
    const calls = [];
    let completed;
    const engine = new WakeWordEngine({ duckMedia: false, onWake: ({ text }) => {
      completed = { text, heardSpeech: engine.heardCommandSpeech };
      engine.cancelCommandCapture();
    } });
    window.fetch = async url => {
      calls.push(new URL(url).pathname);
      return new Response(JSON.stringify({ warming: ['parakeet-local'], text: 'Hey Sakhi' }));
    };
    try {
      await engine._warmBackendSpeech();
      engine.isRunning = true;
      engine.ring.push(Float32Array.from({ length: 11200 }, (_, i) =>
        i < 7500 ? 0.04 * Math.sin(2 * Math.PI * 180 * i / 16000) : 0));
      await engine._pollWakeSpotter();
      return { calls, completed, recogniser: engine.wakeSttEngine };
    } finally { window.fetch = originalFetch; }
  });
  assert.deepEqual(wakeResult, { calls: ['/api/speech/preload', '/api/stt'], completed: { text: '', heardSpeech: false }, recogniser: 'parakeet-local' });
  console.log('PASS: Island reports a bare wake immediately after recognition');
  const endpoint = await island.evaluate(async () => {
    const { WakeWordEngine } = await import('/src/widget/wake-word.js');
    let now = Date.now();
    let finishedAt;
    let commands = 0;
    const engine = new WakeWordEngine({ duckMedia: false, onCommandAudio: () => {
      finishedAt = now;
      commands++;
    } });
    const speech = Float32Array.from({ length: 1024 }, (_, i) => 0.09 * Math.sin(2 * Math.PI * 440 * i / 16000));
    const silence = new Float32Array(1024);
    const feed = (frame, count) => {
      for (let i = 0; i < count && engine.capturingCommand; i++) engine._appendCommandAudio(frame, now += 64);
    };
    engine.beginManualCapture({ preRollMs: 0 });
    feed(speech, 8);
    feed(silence, 4);
    const keptListening = engine.capturingCommand;
    feed(speech, 8);
    const lastSpeech = now;
    feed(silence, 20);
    return { keptListening, commands, silenceMs: finishedAt - lastSpeech };
  });
  assert.deepEqual(endpoint, { keptListening: true, commands: 1, silenceMs: 576 });
  console.log(`PASS: Island ends after ${endpoint.silenceMs} ms of quiet and keeps listening through a mid-command pause`);
  const earlyDecode = await island.evaluate(async () => {
    const { WakeWordEngine, finishCommandDecode } = await import('/src/widget/wake-word.js');
    let now = Date.now();
    const attempts = [];
    let completed;
    const engine = new WakeWordEngine({ duckMedia: false,
      prepareCommandAudio: async (pcm, _rate, signal) => {
        attempts.push({ pcm, signal, at: now });
        return { text: 'Click Music', utteranceId: 'fixture-speaker-verdict' };
      },
      onCommandAudio: (pcm, _rate, { prepared }) => { completed = { pcm, prepared, at: now }; },
    });
    const speech = Float32Array.from({ length: 1024 }, (_, i) => 0.09 * Math.sin(2 * Math.PI * 440 * i / 16000));
    const silence = new Float32Array(1024);
    engine.beginManualCapture({ preRollMs: 0 });
    function feed(frame, count) {
      for (let i = 0; i < count && engine.capturingCommand; i++) engine._appendCommandAudio(frame, now += 64);
    }
    feed(speech, 12);
    feed(silence, 5);
    feed(speech, 8);
    feed(silence, 10);
    const result = await finishCommandDecode(completed.prepared, undefined, () => {
      throw new Error('The final PCM matched the last decode');
    });
    return { aborted: attempts[0].signal.aborted, reused: completed.pcm.every((sample, i) => sample === attempts[1].pcm[i]),
      advanceMs: completed.at - attempts[1].at, utteranceId: result.utteranceId };
  });
  assert.deepEqual(earlyDecode, { aborted: true, reused: true, advanceMs: 320, utteranceId: 'fixture-speaker-verdict' });
  console.log('PASS: early voice decoding cancels when speech resumes and reuses only identical final audio');
  for (const [transcript, agent, voice, reply] of [
    ['Hey ChatGPT', 'sakhi', 'af_heart'],
    ['Vision are you there?', 'vision', 'bm_george', 'VISION here.'],
  ]) {
    const spoken = island.waitForRequest(request => request.url().endsWith('/tts/stream'));
    await island.evaluate(text => window.__sakhiHandleVoiceTranscript(text, { via: 'click' }), transcript);
    const request = (await spoken).postDataJSON();
    assert.equal(request.voice, voice);
    await island.locator(`.sakhi-ascii-orb[data-agent="${agent}"]`).waitFor();
    await island.locator('#vb-reply-body').filter({ hasText: reply ?? request.text }).waitFor();
    if (agent === 'vision') {
      await island.screenshot({ path: '.test-temp/voice-address-1920x1080.png', animations: 'disabled' });
    }
    await island.evaluate(() => window.__sakhiCancelVoiceCapture());
  }
  assert.deepEqual(await island.evaluate(async () => {
    const { finalAssistantUtterance } = await import('/src/voice/assistantUtterance.ts');
    return [
      finalAssistantUtterance('', '@vision'),
      finalAssistantUtterance('Hey,', '@vision'),
      finalAssistantUtterance('What are my options?', '@vision'),
      finalAssistantUtterance('Vision, are you there?', '@sakhi'),
    ];
  }), ['', '', '@vision What are my options?', 'Vision, are you there?']);
  console.log('PASS: leader and specialist speak with their own voices; empty finals are never promoted to commands');
  const finalSpeech = island.waitForRequest(request => request.url().endsWith('/tts/stream'));
  await island.evaluate(() => {
    const stream = { onPhase: () => stream, onToken: () => stream, onError: () => stream, onDone(cb) {
      queueMicrotask(() => cb('The answer arrived in the final message.'));
      return stream;
    } };
    window.sakhi = { ...window.sakhi, ai: { ask: () => stream } };
    return window.__sakhiHandleVoiceTranscript('Tell me something interesting');
  });
  assert.equal((await finalSpeech).postDataJSON().text, 'The answer arrived in the final message.');
  await island.locator('#vb-reply-body').filter({ hasText: 'The answer arrived in the final message.' }).waitFor();
  await mkdir('.test-temp', { recursive: true });
  await island.screenshot({ path: '.test-temp/sakhi-voice-1920x1080.png', animations: 'disabled' });
  console.log('PASS: Island plays final-only replies and renders the voice bar at 1920×1080');

  await island.route('**/api/browser-profiles/**/picture', route => route.fulfill({ path: 'public/logo.png', contentType: 'image/png' }));
  await island.evaluate(() => {
    window.profileRequests = [];
    const question = 'Which Chrome profile should I use?';
    const choices = [
      { id: 'chrome:work', kind: 'profile', label: 'Work', image: '/api/browser-profiles/chrome%3Awork/picture' },
      { id: 'chrome:personal', kind: 'profile', label: 'Personal' },
      { id: 'chrome:school', kind: 'profile', label: 'School' },
      { id: 'chrome:guest', kind: 'profile', label: 'Guest' },
    ];
    window.sakhi.ai.ask = ({ text }) => {
      window.profileRequests.push(text);
      const stream = { onPhase: () => stream, onToken: () => stream, onError: () => stream, onDone(cb) {
        if (text === 'Open YouTube') queueMicrotask(() => cb(question, { clarification: { question, choices } }));
        else queueMicrotask(() => cb('Opening YouTube.'));
        return stream;
      } };
      return stream;
    };
    return window.__sakhiHandleVoiceTranscript('Open YouTube');
  });
  const choices = island.getByRole('group', { name: 'Which Chrome profile should I use?' });
  await choices.getByRole('button', { name: '1. Work', exact: true }).waitFor();
  await island.waitForFunction(() => document.querySelector('.vb-profile-avatar img')?.naturalWidth > 0);
  assert.equal(await choices.getByRole('button').count(), 4);
  assert.equal(await choices.getByRole('button', { name: '2. Personal' }).locator('.vb-profile-avatar').innerText(), 'P');
  assert.ok(await choices.evaluate(el => el.scrollWidth === el.clientWidth));
  assert.equal(await island.getByRole('button', { name: 'Open chat' }).count(), 0);
  await island.screenshot({ path: '.test-temp/sakhi-island-profiles-1920x1080.png', animations: 'disabled' });
  await choices.getByRole('button', { name: '4. Guest' }).click();
  await island.waitForFunction(() => window.profileRequests[1] === '4');
  await island.evaluate(() => window.__sakhiHandleVoiceTranscript('Open YouTube'));
  await choices.getByRole('button', { name: '1. Work' }).waitFor();
  await island.evaluate(() => window.__sakhiHandleVoiceTranscript('the second one'));
  assert.deepEqual(await island.evaluate(() => window.profileRequests), ['Open YouTube', '4', 'Open YouTube', 'the second one']);
  await island.close();
  console.log('PASS: Island shows circular profile photos and initials, scrolls vertically, and sends tapped or spoken choices');

  const widget = await browser.newPage({ viewport: { width: 1100, height: 850 } });
  widget.on('pageerror', error => errors.push(error.message));
  await widget.route('**/api/**', route => route.fulfill({ json: { devices: [], events: [], active: false } }));
  await widget.goto('http://127.0.0.1:4201/scripts/voice-widget-qa.html?widget');
  await widget.locator('.di-island').waitFor();
  await widget.waitForTimeout(500);
  await widget.evaluate(() => { window.qa.commits = 0; window.qa.state({ active: true, state: 'executing', mode: 'voice' }); });
  await widget.getByRole('button', { name: 'Stop', exact: true }).click();
  await widget.waitForFunction(() => document.querySelector('.di-island').classList.contains('is-rest'));
  assert.equal(await widget.evaluate(() => window.qa.stopCount), 1, 'Stop resets UI before any main-process acknowledgement');
  await widget.getByRole('button', { name: 'Show clock', exact: true }).click();
  await widget.waitForTimeout(350);
  assert.ok(await widget.evaluate(() => window.qa.commits < 12), 'Expansion must not rerender React every frame');
  assert.equal(await widget.locator('.di-shape').count(), 0);
  assert.equal(await widget.locator('.di-island').evaluate(el => getComputedStyle(el).transitionDuration.split(',')[0].trim()), '0.28s');
  await widget.screenshot({ path: '.test-temp/qa-widget-smooth.png' });
  await widget.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await widget.locator('.di-island').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  await widget.close();
  console.log('PASS: immediate Stop feedback, bounded React commits while resizing, 280ms motion, reduced motion');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
