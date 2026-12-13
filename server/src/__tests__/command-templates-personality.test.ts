import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickReply, isSmallTalk } from '../agents/triage.js';
import { matchSearchTemplate } from '../intents/commandTemplates.js';
import { quickClassify } from '../intents/workspaceIntent.js';
import { parseTransport } from '../remote/mediaSession.js';
import { routeByKeywords } from '../agents/router.js';
import { tryLocalIntent } from '../intents/local.js';

test('personality greetings respond directly without LLM for varied prompts', () => {
  for (const prompt of [
    'hey sakhi',
    'Hey Sakhi, should I help you?',
    'can you help me',
    'are you ready',
    'what is up',
    'hello',
  ]) {
    assert.equal(isSmallTalk(prompt), true, prompt);
    const reply = quickReply(prompt);
    assert.ok(reply && reply.length > 3, `Expected non-empty quickReply for "${prompt}"`);
  }
});

test('matchSearchTemplate substitutes search keyword cleanly for open-and-search commands', () => {
  assert.equal(matchSearchTemplate('Open YouTube')?.url, 'https://www.youtube.com');
  const yt = matchSearchTemplate('open youtube and search for lofi beats');
  assert.equal(yt?.template.key, 'youtube');
  assert.equal(yt?.query, 'lofi beats');
  assert.equal(yt?.url, 'https://www.youtube.com/results?search_query=lofi%20beats');

  const g = matchSearchTemplate('Hey Sakhi, please open Google and search TypeScript tips');
  assert.equal(g?.template.key, 'google');
  assert.equal(g?.url, 'https://www.google.com/search?q=TypeScript%20tips');

  const az = matchSearchTemplate('search wireless mouse on amazon');
  assert.equal(az?.template.key, 'amazon');
  assert.equal(az?.url, 'https://www.amazon.in/s?k=wireless%20mouse');

  assert.equal(matchSearchTemplate('open youtube and play believer and click the third'), null);

  const chromeYt = matchSearchTemplate('open chrome and youtube');
  assert.equal(chromeYt?.template.key, 'youtube');
  assert.equal(chromeYt?.url, 'https://www.youtube.com');
  assert.equal(chromeYt?.browser, 'chrome');

  const chromeSearch = matchSearchTemplate('open chrome and search latest AI news');
  assert.equal(chromeSearch?.template.key, 'google');
  assert.equal(chromeSearch?.query, 'latest AI news');
  assert.equal(chromeSearch?.url, 'https://www.google.com/search?q=latest%20AI%20news');
  assert.equal(chromeSearch?.browser, 'chrome');

  const ytSpaced = matchSearchTemplate('open you tube and search lofi jazz');
  assert.equal(ytSpaced?.template.key, 'youtube');
  assert.equal(ytSpaced?.query, 'lofi jazz');
  assert.equal(quickClassify("open what's app")?.steps[0]?.fields.application, 'whatsapp');
  assert.equal(quickClassify('open chrome and youtube')?.steps[0]?.fields.action, 'system.openUrl');
});

test('parseTransport and routeByKeywords handle pause on screen deterministically without LLM', async () => {
  for (const phrase of ['pause', 'pause on screen', 'pause the screen', 'pause video on screen', 'pause it']) {
    assert.equal(parseTransport(phrase)?.op, 'pause', phrase);
    const route = await routeByKeywords(phrase);
    assert.equal(route?.direct, true, phrase);
    assert.equal(route?.fallback?.tool, 'media', phrase);
  }
  assert.equal(parseTransport('resume on screen')?.op, 'play');

  const ytRoute = await routeByKeywords('open youtube and search for react hooks');
  assert.equal(ytRoute?.direct, true);
  assert.equal(ytRoute?.fallback?.tool, 'browser');
  assert.equal(ytRoute?.fallback?.args.url, 'https://www.youtube.com/results?search_query=react%20hooks');
});

test('tryLocalIntent never matches coding/generation prompts', async () => {
  assert.equal(await tryLocalIntent('write a Python script to search YouTube'), null);
  assert.equal(await tryLocalIntent('generate React code for a dashboard'), null);
});
