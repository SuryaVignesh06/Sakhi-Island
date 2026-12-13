import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { asksAboutForeground } from '../src/shared/visual-input.js';

const require = createRequire(import.meta.url);
const { foregroundReply } = require('../electron/foreground-context.cjs');

test('recognizes direct foreground-app questions before screen explanation', () => {
  for (const prompt of [
    'What am I using right now, on the screen, on the desktop itself?',
    'What I’m using right now, on the screen, on the desktop itself',
    'Which app am I currently using?', 'Can you tell me what is the active window?',
    'What application is in focus on this screen?',
  ]) assert.equal(asksAboutForeground(prompt), true, prompt);
  for (const prompt of ['What is on my screen?', 'What am I using to record a screen?', 'Which app should I use?', 'What am I looking at?']) {
    assert.equal(asksAboutForeground(prompt), false, prompt);
  }
});

test('reports the foreground app and keeps the assistant focus handoff explicit', () => {
  assert.equal(foregroundReply({ pid: 1, app: 'ChatGPT.exe', title: 'ChatGPT' }), 'You’re using ChatGPT.');
  assert.equal(foregroundReply({ pid: 1, app: 'ChatGPT', title: 'Conversation', own: true }), 'Before you opened Sakhi, you were using ChatGPT.\n\nWindow: Conversation');
  assert.match(foregroundReply({ pid: 1, app: 'chrome.exe', title: 'ChatGPT - Google Chrome' }), /ChatGPT in Google Chrome/);
  assert.equal(foregroundReply({ pid: 2, app: 'explorer', desktop: true }),
    process.platform === 'win32' ? 'The Windows desktop is in front.' : 'The desktop is in front.');
  assert.equal(foregroundReply({ pid: 0, app: 'chrome' }), 'I couldn’t identify an active desktop app.');
  assert.doesNotMatch(foregroundReply({ pid: 2, app: 'chrome.exe', title: 'ChatGPT - Google Search - Google Chrome' }), /using ChatGPT/);
});
