/**
 * Normalizes common English STT/ASR phonetic splits and compound brand/app errors
 * (e.g. "what's app" -> "WhatsApp", "you tube" -> "YouTube") before wake-word,
 * local intent, and command-template matching.
 *
 * Pure: no Node imports, so both desktop UI and backend share identical rules.
 */

const REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^\s*(?:a|uh|eh)?\s*chat\s*g\s*p\s*t([.?!]*)\s*$/i, 'Hey ChatGPT$1'],
  [/\b(?:a|uh|eh)\s+chat\s*gpt\b/gi, 'ChatGPT'],
  [/\bwhat['’]?s\s+app\b/gi, 'WhatsApp'],
  [/\bwhats\s+app\b/gi, 'WhatsApp'],
  [/\bwhat\s+app\b/gi, 'WhatsApp'],
  [/\bwats\s*app\b/gi, 'WhatsApp'],
  [/\byou\s+tube\b/gi, 'YouTube'],
  [/\b(?:v\s*s|vc)\s+code\b/gi, 'VS Code'],
  [/\b(?:chart|charted|chad|chap|shot|chat|jhat)\s+g\s*p\s*t\b/gi, 'ChatGPT'],
  [/\b(?:chart|charted|chad|chap|shot)\s*gpt\b/gi, 'ChatGPT'],
  [/\bchat\s+gpt\b/gi, 'ChatGPT'],
  [/\bchat\s*j\s*p\s*t\b/gi, 'ChatGPT'],
  [/^\s*(hey|hi|hello|ok|okay)[,\s.]+edit\b/i, '$1, Edith'],
  [/^\s*(hey|hi|hello|ok|okay)[,\s.]+(?:mission|vishnu|vission|fission)\b/i, '$1, Vision'],
  [/\bopen\s+a\s*i\b/gi, 'OpenAI'],
  [/\bg\s+mail\b/gi, 'Gmail'],
  [/\bnot\s+pad\b/gi, 'Notepad'],
  [/\bnote\s+pad\b/gi, 'Notepad'],
  [/\bfire\s+fox\b/gi, 'Firefox'],
  [/\bpower\s+point\b/gi, 'PowerPoint'],
  [/\bspot\s*i\s*fy\b/gi, 'Spotify'],
  [/\bdis\s+cord\b/gi, 'Discord'],
  [/\btele\s+gram\b/gi, 'Telegram'],
  [/\bsecond\s+to\b/gi, 'second'],
];

export function normalizeSpokenEnglish(text: string): string {
  let out = String(text ?? '');
  if (!out) return '';
  for (const [pattern, replacement] of REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}
