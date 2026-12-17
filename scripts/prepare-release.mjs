import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

if (process.platform === 'darwin' && process.arch !== 'arm64') {
  throw new Error('Build the macOS installer on Apple Silicon with an arm64 Node.js installation.');
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stage = path.join(root, '.release-app');
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({
  name: 'sakhi-desktop', version: pkg.version, description: 'Sakhi desktop AI assistant',
  author: 'SuryaVignesh06', main: 'electron/main.cjs', dependencies: pkg.dependencies,
}, null, 2));
const platformAssets = process.platform === 'win32' ? ['native'] : [];
for (const dir of ['dist', 'electron', ...platformAssets, 'extensions']) {
  fs.cpSync(path.join(root, dir), path.join(stage, dir), {
    recursive: true, filter: source => !/test_drawing/.test(source),
  });
}
fs.cpSync(path.join(root, 'sakhi.config.json'), path.join(stage, 'sakhi.config.json'));
fs.cpSync(path.join(root, 'src/assets/fonts/Inter-Tight-OFL.txt'), path.join(stage, 'Inter-Tight-OFL.txt'));
const server = path.join(stage, 'server');
fs.mkdirSync(server, { recursive: true });
fs.cpSync(path.join(root, 'server/dist'), path.join(server, 'dist'), { recursive: true });
fs.cpSync(path.join(root, 'server/package.json'), path.join(server, 'package.json'));
// Package local speech models without inheriting the rest of the developer's cache.
const modelCaches = [
  process.env.SAKHI_HF_CACHE || process.env.HF_HOME || process.env.TRANSFORMERS_CACHE,
  path.join(root, 'server/node_modules/@huggingface/transformers/.cache'),
].filter(Boolean);
const tokenizerFiles = ['config.json', 'tokenizer.json', 'tokenizer_config.json'];
const recognizerFiles = [...tokenizerFiles, 'generation_config.json', 'preprocessor_config.json',
  'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'];
const kokoroId = 'Kokoro-82M-v1.0-ONNX';
const kokoroDirs = [process.env.KOKORO_MODEL_DIR, ...modelCaches.map(cache => path.join(cache, 'onnx-community', kokoroId))].filter(Boolean);
const kokoroVariants = ['onnx/model.onnx', 'onnx/model_fp16.onnx', 'onnx/model_quantized.onnx', 'onnx/model_q4.onnx'];
const kokoroWeights = kokoroVariants.find(weight =>
  kokoroDirs.some(dir => [...tokenizerFiles, weight].every(file => fs.existsSync(path.join(dir, file))))
);
if (!kokoroWeights && process.env.SAKHI_ALLOW_MISSING_SPEECH_MODELS !== '1') {
  throw new Error('Kokoro is missing its offline tokenizer or model weights. Populate the local model cache before packaging.');
}
for (const [name, id, files] of [
  ['kokoro', kokoroId, [...tokenizerFiles, kokoroWeights]],
  ['moonshine', 'moonshine-base-ONNX', recognizerFiles],
  ['whisper', 'whisper-base.en', recognizerFiles],
]) {
  if (files.some(file => !file)) continue;
  const source = (name === 'kokoro' ? kokoroDirs : modelCaches.map(cache => path.join(cache, 'onnx-community', id)))
    .find(dir => files.every(file => fs.existsSync(path.join(dir, file))));
  if (!source) {
    console.warn(`${name} is missing local weights and will be unavailable on a clean install.`);
    continue;
  }
  for (const file of files) {
    const target = path.join(server, 'models', name, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(source, file), target);
  }
  if (name === 'moonshine') {
    fs.copyFileSync(path.join(root, 'docs/third-party/moonshine-MIT.txt'), path.join(server, 'models/moonshine/LICENSE.txt'));
  }
  if (name === 'kokoro') {
    for (const file of kokoroVariants.filter(file => file !== kokoroWeights)) {
      fs.rmSync(path.join(server, 'models', name, file), { force: true });
    }
  }
}
// Native commands are runtime assets, not emitted by TypeScript.
function copyCommands(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const source = path.join(dir, entry.name);
    if (entry.isDirectory()) copyCommands(source);
    else if (/\.(ps1|py)$/.test(source)) {
      const target = path.join(server, 'dist', path.relative(path.join(root, 'server/src'), source));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target);
    }
  }
}
copyCommands(path.join(root, 'server/src'));
if (process.platform === 'darwin') {
  execFileSync('xcrun', ['swiftc', '-O', path.join(root, 'server/src/tools/macAccessibility.swift'),
    '-o', path.join(server, 'dist/tools/sakhi-accessibility')], { stdio: 'inherit' });
}
// Ask npm for the installed production dependency closure; omit development tools.
const npmCli = process.env.npm_execpath || require.resolve('npm/bin/npm-cli.js', { paths: [path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules'), path.dirname(process.execPath)] });
for (const [cwd, destination] of [[path.join(root, 'server'), path.join(server, 'node_modules')], [root, path.join(stage, 'node_modules')]]) {
  const installed = JSON.parse(execFileSync(process.execPath, [npmCli, 'query', ':not(.dev)'], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  for (const dep of installed) {
    if (!dep.location?.startsWith('node_modules/')) continue;
    const target = path.join(destination, dep.location.slice('node_modules/'.length));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(dep.path, target, { recursive: true, filter: source => !/[\\/]\.cache([\\/]|$)/.test(source) && !/\.tmp\d+$/.test(source) });
  }
}
fs.cpSync(path.join(root, 'server/node_modules/.prisma'), path.join(server, 'node_modules/.prisma'), { recursive: true, filter: source => !/\.tmp\d+$/.test(source) });
// A new, empty schema: never ship the developer's database or credentials.
const template = path.join(server, 'empty.db');
if (fs.existsSync(template)) fs.unlinkSync(template);
fs.writeFileSync(template, '');
execFileSync(process.execPath, [path.join(root, 'server/node_modules/prisma/build/index.js'), 'db', 'push', '--schema', path.join(root, 'server/prisma/schema.prisma'), '--skip-generate'], {
  cwd: root, env: { ...process.env, DATABASE_URL: `file:${template.replaceAll('\\', '/')}` }, stdio: 'inherit',
});
console.log(`Prepared clean ${process.platform}/${process.arch} release payload.`);
