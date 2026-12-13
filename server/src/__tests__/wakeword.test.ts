import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixName, matchesWake, stripWake } from '../audio/wakeWord.js';
import { normalizeSpokenEnglish } from '../audio/transcriptNorm.js';

test('normalizes STT phonetic splits cleanly', () => {
  assert.equal(normalizeSpokenEnglish("open what's app"), 'open WhatsApp');
  assert.equal(normalizeSpokenEnglish('open whats app'), 'open WhatsApp');
  assert.equal(normalizeSpokenEnglish('open you tube and play music'), 'open YouTube and play music');
  assert.equal(normalizeSpokenEnglish('open v s code'), 'open VS Code');
});

test('the ways recognisers write the name all become "Sakhi"', () => {
  assert.equal(fixName('hey Sakai open youtube'), 'hey Sakhi open youtube');
  assert.equal(fixName('Sa khee, what time is it'), 'Sakhi, what time is it');
  assert.equal(fixName('Sakshi called'), 'Sakshi called');
  assert.equal(fixName('Heisaki.'), 'Hei Sakhi.');
  assert.equal(fixName('Heysaki open Chrome'), 'Hey Sakhi open Chrome');
});

test('calling Sakhi wakes her', () => {
  for (const said of ['Saki', 'Hey Saki', 'Sakhi', 'Sakai.', 'Hey Sakhi', 'hey sakhee open youtube', 'OK Saki', 'Sakhi, play music', 'sa khi']) {
    assert.equal(matchesWake(said), true, said);
  }
});

test('distinguishes "Hey WhatsApp Sakhi" from "Hey Sakhi, open WhatsApp"', () => {
  assert.equal(matchesWake('Hey WhatsApp Sakhi'), false);
  assert.equal(matchesWake("Hey what's app Sakhi"), false);
  assert.equal(matchesWake('Hey Sakhi, open WhatsApp'), true);
  assert.equal(stripWake("Hey Sakhi, open what's app"), 'open WhatsApp');
  assert.equal(matchesWake('open WhatsApp, Sakhi'), true);
  assert.equal(stripWake('open WhatsApp, Sakhi'), 'open WhatsApp');
});

test('other names and passing mentions do not', () => {
  for (const said of [
    'Sakshi', 'hey Sakshi', 'Sachin', 'Sukhi', 'Suki', 'Sakura', 'Shakti', 'sake', 'set the timer',
    'for goodness sake', 'I was talking to Sakhi about the report yesterday',
  ]) {
    assert.equal(matchesWake(said), false, said);
  }
});
