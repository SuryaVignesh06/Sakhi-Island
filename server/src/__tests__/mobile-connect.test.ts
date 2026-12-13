import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickClassify } from '../intents/workspaceIntent.js';
import { requestPermission, answerPermission, clearSessionGrants, listPending } from '../tools/permissions.js';

test('mobile app list creates four separate desktop launches without a model', () => {
  for (const sentence of [
    'open VS Code, Spotify, WhatsApp, and Chrome',
    'open VS Code, Spotify, WhatsApp and Chrome all at once',
    'please launch vscode and spotify together',
  ]) {
    const plan = quickClassify(sentence);
    assert.ok(plan);
    const expected = sentence.includes('please') ? ['vscode', 'spotify'] : ['vs code', 'spotify', 'whatsapp', 'chrome'];
    assert.deepEqual(plan.steps.map(step => step.fields.application), expected);
    assert.ok(plan.steps.every(step => step.fields.action === 'system.openApplication'));
  }
});

test('compound workflows and an ordinary single app keep their existing routing', () => {
  assert.equal(quickClassify('open chrome')?.steps[0].fields.application, 'chrome');
  assert.notEqual(quickClassify('open notepad and type hello')?.steps[0].fields.action, 'system.openApplication');
});

test('one phone cannot answer another phones permission prompt', async () => {
  clearSessionGrants();
  const signal = new AbortController();
  const waiting = requestPermission('desktop', 'Open an app', signal.signal, 'mobile:phone-a:turn-a');
  const ask = listPending().find(item => item.tool === 'desktop');
  assert.ok(ask);
  assert.equal(answerPermission(ask.id, true, false, 'mobile:phone-b:turn-b').ok, false);
  assert.equal(answerPermission(ask.id, false, false, 'mobile:phone-a:turn-a').ok, true);
  assert.equal((await waiting).granted, false);
});
