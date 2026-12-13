import { _electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const scratch = path.join(root, '.test-temp');
fs.mkdirSync(scratch, { recursive: true });
const data = fs.mkdtempSync(path.join(scratch, 'release-smoke-'));
const env = { ...process.env, APPDATA: data, LOCALAPPDATA: data, PORT: '3107',
  SAKHI_SECURITY_DIR: path.join(data, 'security'), SAKHI_JOBS_FILE: path.join(data, 'jobs.json') };
delete env.ELECTRON_RUN_AS_NODE;
console.log(`Launching packaged app on ${process.platform} ${process.arch}`);
const app = await _electron.launch({ executablePath: path.resolve(process.argv[2] || 'release/win-unpacked/Sakhi.exe'),
  args: [`--user-data-dir=${path.join(data, 'chromium')}`], env, timeout: 60000 });
app.process().stdout.on('data', chunk => process.stdout.write(chunk));
app.process().stderr.on('data', chunk => process.stderr.write(chunk));
try {
  if (!await app.evaluate(({ app }) => app.isPackaged)) throw new Error('The smoke test requires a packaged app.');
  const page = await app.firstWindow({ timeout: 60000 });
  await page.waitForLoadState('domcontentloaded');
  await page.locator('#island-shell').waitFor({ state: 'visible', timeout: 30000 });
  console.log('Packaged Island is visible.');
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: path.join(data, 'desktop-1920x1080.png'), timeout: 10000 });
  const deadline = Date.now() + 60000;
  let healthy = false;
  while (Date.now() < deadline) {
    try {
      const r = await fetch('http://127.0.0.1:3107/api/health', { signal: AbortSignal.timeout(2000) });
      if (r.ok) { console.log('Backend:', await r.text()); healthy = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!healthy) throw new Error('Packaged backend did not become healthy.');
  const privateResponse = await fetch('http://127.0.0.1:3107/api/conversations', { signal: AbortSignal.timeout(5000) });
  if (privateResponse.status !== 401) throw new Error(`Unexpected status for unauthenticated conversations: ${privateResponse.status}`);
  console.log('Packaged app started and rejected unauthenticated API access.');

  const wakeSample = fs.readFileSync(path.join(root, 'apk', 'qa-wake.wav'));
  let pcm = null;
  for (let offset = 12; offset + 8 <= wakeSample.length;) {
    const size = wakeSample.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (wakeSample.toString('ascii', offset, offset + 4) === 'data') {
      pcm = Array.from({ length: size / 2 }, (_, i) => wakeSample.readInt16LE(start + i * 2) / 32768);
      break;
    }
    offset = start + size + size % 2;
  }
  if (!pcm?.length) throw new Error('The wake-word fixture has no audio.');
  const transcription = await page.evaluate(async samples => {
    const response = await fetch(`${window.__SAKHI_API_BASE__}/api/stt?engine=moonshine&purpose=wake`, {
      method: 'POST', headers: { 'Content-Type': 'application/octet-stream' },
      body: Float32Array.from(samples), signal: AbortSignal.timeout(45000),
    });
    return { status: response.status, ...await response.json() };
  }, pcm);
  if (transcription.status !== 200 || transcription.engine !== 'moonshine' || !/\bsakhi\b/i.test(transcription.text)) {
    throw new Error(`Packaged offline wake transcription failed: ${JSON.stringify(transcription)}`);
  }
  console.log('Packaged offline speech recognition heard “Sakhi”.');
} finally {
  const timer = setTimeout(() => {
    console.error('The packaged app did not exit within 10 seconds.');
    app.process().kill();
    process.exitCode = 1;
  }, 10000);
  try {
    await app.close();
  } finally {
    clearTimeout(timer);
  }
}
if (!process.exitCode) console.log('Packaged app smoke test passed.');
