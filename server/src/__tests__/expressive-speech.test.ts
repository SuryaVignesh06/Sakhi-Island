import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseExpressiveSpeech, pronunciation, sentenceDelivery, shapeSpeechAudio, withoutSpeechAnnotations } from '../audio/expressiveSpeech.js';

test('expression, pauses, and endings affect ordered phrases without audible instructions', () => {
  const phrases = parseExpressiveSpeech('[warm, reassuring] It’s okay. [short pause] [suddenly excited] Look! [soft whisper] Come closer.', 1);
  assert.deepEqual(phrases.map(phrase => phrase.text), ['It’s okay.', 'Look!', 'Come closer.']);
  assert.ok(phrases[0].rate < 1 && phrases[0].gain < 1);
  assert.ok(phrases[1].rate > 1);
  assert.equal(phrases[1].pauseMs, 220);
  assert.equal(phrases[2].gain, 0.5);
  assert.equal(parseExpressiveSpeech('[voice trails off] Goodbye.')[0].fade, true);
});

test('unknown or unsupported reactions stay silent, including an unfinished tag', () => {
  const phrases = parseExpressiveSpeech('[gentle laugh] Hello. [unknown command] Good morning. [shaky breath');
  assert.deepEqual(phrases.map(phrase => phrase.text), ['Hello. Good morning.']);
  assert.ok(phrases.every(phrase => phrase.gain === 1 && phrase.rate === 1));
  assert.equal(withoutSpeechAnnotations('Keep this [bad tag]').trim(), 'Keep this');
  assert.equal(withoutSpeechAnnotations('Keep this [bad [nested] tag]').trim(), 'Keep this');
});

test('short pauses add exact PCM silence and a quiet delivery lowers gain', () => {
  const phrase = parseExpressiveSpeech('[short pause] [soft whisper] Hello.', 1)[0];
  const pcm = shapeSpeechAudio(new Float32Array([0.8, -0.8]), 1000, phrase);
  assert.equal(pcm.length, 222);
  assert.ok(pcm.subarray(0, 220).every(x => x === 0));
  assert.ok(Math.abs(pcm[220] - 0.4) < 0.0001);
});

test('pronunciation expands common forms and preserves Telugu text and names', () => {
  assert.equal(pronunciation('125, ₹499, 25%, 6:30 AM.'), 'one hundred twenty-five, four hundred ninety-nine rupees, twenty-five percent, six thirty A.M.');
  assert.equal(pronunciation('23/12/2026'), 'twenty-three December, two thousand twenty-six');
  assert.equal(pronunciation('12/23/2026', {}, 'en-US'), 'December twenty-three, two thousand twenty-six');
  assert.equal(pronunciation('Vignesh uses SQL and an API.', { SQL: 'sequel' }), 'Vignesh uses sequel and an A.P.I.');
  assert.equal(pronunciation('సరే, open Chrome at 6.'), 'సరే, open Chrome at 6.');
});


test('ordinary chat gets local delivery cues and explicit neutral wins', () => {
  const plain = parseExpressiveSpeech('Great news!')[0];
  assert.equal(sentenceDelivery(plain, plain.text, 1).deliveryTag, 'excited');
  assert.equal(sentenceDelivery(plain, 'Open Settings.', 1), plain);
  const neutral = parseExpressiveSpeech('[neutral] Great news!')[0];
  assert.equal(sentenceDelivery(neutral, neutral.text, 1), neutral);
  const tone = Float32Array.from({ length: 24000 }, (_, i) => Math.sin(i / 20));
  const samples = (tag: string) => shapeSpeechAudio(tone, 24000, parseExpressiveSpeech(tag + ' Hello.', 1)[0], 1);
  assert.ok(samples('[excited]').length < tone.length);
  assert.ok(samples('[sad]').length > tone.length);
  assert.equal(samples('[neutral]'), tone);
});
