// src/widget/wispr-formatter.js — Deterministic rule-based English grammar & Wispr-style point formatter (Zero AI model)

const PROPER_NOUNS = new Map([
  ['youtube', 'YouTube'],
  ['google', 'Google'],
  ['windows', 'Windows'],
  ['chrome', 'Chrome'],
  ['edge', 'Edge'],
  ['sakhi', 'Sakhi'],
  ['whatsapp', 'WhatsApp'],
  ['chatgpt', 'ChatGPT'],
  ['openai', 'OpenAI'],
  ['github', 'GitHub'],
  ['vscode', 'VS Code'],
  ['typescript', 'TypeScript'],
  ['javascript', 'JavaScript'],
  ['python', 'Python'],
  ['java', 'Java'],
  ['kotlin', 'Kotlin'],
  ['api', 'API'],
  ['apis', 'APIs'],
  ['url', 'URL'],
  ['urls', 'URLs'],
  ['sql', 'SQL'],
  ['html', 'HTML'],
  ['css', 'CSS'],
  ['json', 'JSON'],
  ['jvm', 'JVM'],
  ['jdk', 'JDK'],
  ['ui', 'UI'],
  ['ux', 'UX'],
  ['ok', 'OK'],
  ['id', 'ID'],
  ['electron', 'Electron'],
  ['iphone', 'iPhone'],
  ['ipad', 'iPad'],
  ['macos', 'macOS'],
  ['android', 'Android'],
  ['monday', 'Monday'],
  ['tuesday', 'Tuesday'],
  ['wednesday', 'Wednesday'],
  ['thursday', 'Thursday'],
  ['friday', 'Friday'],
  ['saturday', 'Saturday'],
  ['sunday', 'Sunday'],
  ['january', 'January'],
  ['february', 'February'],
  ['march', 'March'],
  ['april', 'April'],
  ['june', 'June'],
  ['july', 'July'],
  ['august', 'August'],
  ['september', 'September'],
  ['october', 'October'],
  ['november', 'November'],
  ['december', 'December'],
]);

const CONTRACTIONS = new Map([
  ['im', "I'm"],
  ['ive', "I've"],
  ['ill', "I'll"],
  ['id', "I'd"],
  ['dont', "don't"],
  ['doesnt', "doesn't"],
  ['didnt', "didn't"],
  ['cant', "can't"],
  ['wont', "won't"],
  ['isnt', "isn't"],
  ['arent', "aren't"],
  ['wasnt', "wasn't"],
  ['werent', "weren't"],
  ['havent', "haven't"],
  ['hasnt', "hasn't"],
  ['hadnt', "hadn't"],
  ['shouldnt', "shouldn't"],
  ['wouldnt', "wouldn't"],
  ['couldnt', "couldn't"],
  ['mustnt', "mustn't"],
  ['youre', "you're"],
  ['youve', "you've"],
  ['youll', "you'll"],
  ['youd', "you'd"],
  ['theyre', "they're"],
  ['theyve', "they've"],
  ['theyll', "they'll"],
  ['theyd', "they'd"],
  ['weve', "we've"],
  ['thats', "that's"],
  ['whats', "what's"],
  ['heres', "here's"],
  ['theres', "there's"],
  ['wheres', "where's"],
  ['whos', "who's"],
  ['hows', "how's"],
  ['itll', "it'll"],
  ['gonna', 'going to'],
  ['wanna', 'want to'],
  ['gotta', 'got to'],
  ['kinda', 'kind of'],
]);

const QUESTION_STARTER_RE = /^(?:what|what's|why|why's|how|how's|when|when's|where|where's|who|who's|whom|whose|which|can\s+(?:i|you|we|they|he|she|it)|could\s+(?:i|you|we|they|he|she|it)|would\s+(?:you|they|he|she|it)|will\s+(?:you|they|he|she|it)|should\s+(?:i|we|they|you)|shall\s+(?:i|we)|do\s+(?:i|you|we|they)|does\s+(?:he|she|it|this|that)|did\s+(?:i|you|we|they|he|she|it)|is\s+(?:it|this|that|there|he|she)|are\s+(?:you|we|they|there)|am\s+i|have\s+(?:you|we|they)|has\s+(?:he|she|it))\b/i;

const digitWords = 'zero one two three four five six seven eight nine'.split(' ');
const digitPattern = digitWords.join('|') + '|oh|[0-9]+';
const digitGroup = new RegExp('\\b(?:(?:double|triple)\\s+)?(?:' + digitPattern + ')(?:[ -]+(?:(?:double|triple)\\s+)?(?:' + digitPattern + '))*\\b', 'gi');

function spokenLiterals(input) {
  return input.replace(digitGroup, (group, offset) => {
    const words = group.toLowerCase().split(/[ -]+/);
    if (words.length === 1 && !/^\s*\w+[.!]?\s*$/.test(input) &&
        !/\bdollar (?:symbol|sign)\s+$/i.test(input.slice(0, offset))) return group;
    let count = 1;
    let digits = '';
    for (const word of words) {
      if (word === 'double' || word === 'triple') {
        count = word === 'double' ? 2 : 3;
      } else {
        const digit = word === 'oh' ? '0' : /^\d+$/.test(word) ? word : String(digitWords.indexOf(word));
        digits += digit.repeat(count);
        count = 1;
      }
    }
    return digits;
  }).replace(/\bdollar (?:symbol|sign)\b/gi, '$')
    .replace(/\bat (?:sign|symbol)\b/gi, '@')
    .replace(/\b([\w.+-]+)\s+(?:at the rate(?: of)?|at)\s+([\w-]+)(?:\s+dot\s+|\.)(com|org|net|edu|io|in|co|dev)\b/gi,
      (_, user, host, suffix) => (user + '@' + host + '.' + suffix).toLowerCase())
    .replace(/^at the rate[.!]?$/i, '@')
    .replace(/\$\s+(?=\d)/g, '$');
}

function applySpokenCommands(text) {
  return String(text || '')
    .replace(/\b(?:new paragraph|next paragraph)\b/gi, '\n\n')
    .replace(/\b(?:new line|next line)\b/gi, '\n')
    .replace(/\b(?:question mark)\b/gi, '?')
    .replace(/\b(?:exclamation mark|exclamation point)\b/gi, '!')
    .replace(/\b(?:full stop|period)\b/gi, '.')
    .replace(/\b(?:comma)\b/gi, ',')
    .replace(/\b(?:semicolon)\b/gi, ';')
    .replace(/\b(?:colon)\b/gi, ':')
    .replace(/\s*\.\s*([?!,;:])/g, '$1');
}

function stripFillersAndCorrections(text) {
  let out = String(text || '').trim();
  // Remove spoken scratch-that / correction cues by dropping immediately prior word/short fragment
  out = out.replace(/(?:\b[\w']+\b[\s,]*){1,3}\b(?:scratch that|never mind|wait no)\b[\s,.]*/gi, '');
  // Remove hesitation sounds (um, uh, erm, ah, eh, hmm)
  out = out.replace(/(^|[\s,.;:!?])(?:um+|uh+|uhm+|erm+|ah+|eh+|hmm+|mm+)\b[,.]?/gi, '$1').trim();
  // Remove leading conversational throat-clearers when followed by another clause
  out = out.replace(/^(?:(?:okay|ok|well|so|actually|basically|literally)[\s,]+){1,2}(?=[A-Za-z0-9]{2,})/i, '').trim();
  // Collapse immediate stutter repetitions ("I I", "the the", "you you")
  out = out.replace(/\b([A-Za-z']+)\s+\1\b/gi, '$1');
  out = out.replace(/\b([A-Za-z']+)\.\s+\1\b/gi, '$1');
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

function repairWords(text) {
  return text.replace(/\b([A-Za-z]+)\b/g, (word, _g, offset, full) => {
    const lower = word.toLowerCase();
    if (lower === 'i') return 'I';
    if (CONTRACTIONS.has(lower)) return CONTRACTIONS.get(lower);
    if (PROPER_NOUNS.has(lower)) return PROPER_NOUNS.get(lower);
    if (lower === 'lets') {
      const rest = full.slice(offset + word.length);
      if (/^\s+(?:go|do|make|see|check|try|start|open|build|take|talk|keep|use|move|get)\b/i.test(rest)) {
        return "let's";
      }
    }
    return word;
  });
}

function polishSentence(raw, { isBullet = false } = {}) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';

  // Smooth trailing ellipsis fragments created by STT pauses inside a sentence
  s = s.replace(/\.{2,}\s*(?=[A-Za-z])/g, ', ');
  s = s.replace(/\.\s+(?=(?:and|but|or|so|because|while|then)\b)/gi, ', ');
  // Split run-on interrogative clause ("... right now how do we fix this" -> "... right now. How do we fix this?")
  s = s.replace(/([a-z0-9]{2,})\s+((?:what|why|how|when|where|who)\s+(?:do|did|does|can|could|would|will|should|are|is|am|have|has)\s+[a-z]+)/gi, '$1. $2');

  s = repairWords(s);
  // Common spoken-English lexical and irregular grammar repairs
  s = s
    .replace(/\b(would|could|should|must|might)\s+of\b/gi, '$1 have')
    .replace(/\bdidn't\s+(went|did|had|saw|came|made|took|gave|got|found|wrote|spoke)\b/gi, (_m, v) => {
      const base = { went: 'go', did: 'do', had: 'have', saw: 'see', came: 'come', made: 'make', took: 'take', gave: 'give', got: 'get', found: 'find', wrote: 'write', spoke: 'speak' }[v.toLowerCase()];
      return `didn't ${base || v}`;
    })
    .replace(/\b(doesn't|don't)\s+has\b/gi, '$1 have')
    .replace(/\b(he|she|it)\s+don't\b/gi, "$1 doesn't")
    .replace(/\b(I|you|we|they)\s+doesn't\b/gi, "$1 don't")
    .replace(/\bthere\s+is\s+(many|several|multiple|two|three|four|five|some)\b/gi, 'there are $1')
    .replace(/\balot\b/gi, 'a lot')
    .replace(/\brecieve\b/gi, 'receive')
    .replace(/\bseperate\b/gi, 'separate')
    .replace(/\bdefinately\b/gi, 'definitely')
    .replace(/\boccured\b/gi, 'occurred')
    .replace(/\b(i'm|i am)\s+am\b/gi, "I'm")
    .replace(/\ba\s+(?=[aeiou](?:[a-z]+)\b)(?!user\b|use\b|useful\b|unit\b|unique\b|university\b|one\b|once\b)/gi, (m) => m[0] === 'A' ? 'An ' : 'an ')
    .replace(/\ban\s+(?=(?:user|university|unit|unique|one|once|[bcdfghjklmnpqrstvwxyz][a-z]+)\b)(?!hour\b|honest\b|honor\b|heir\b)/gi, (m) => m[0] === 'A' ? 'A ' : 'a ')
    .replace(/^(however|therefore|moreover|meanwhile|actually|instead|finally)\s+(?=[A-Za-z])/i, (_m, adv) => `${adv[0].toUpperCase()}${adv.slice(1).toLowerCase()}, `);

  s = s.replace(/\b(?:(this|that|he|she|it) are|(these|those|we|they|you) is)\b/gi,
    (_match, singular, plural) => singular ? `${singular} is` : `${plural} are`);
  s = s.replace(/\b(I|he|she|it|we|they|you) (?:am|is|are)\b/gi, (_match, subject) => {
    const word = subject.toLowerCase();
    const verb = word === 'i' ? 'am' : /^(?:he|she|it)$/.test(word) ? 'is' : 'are';
    return `${subject} ${verb}`;
  });
  s = s.replace(/\s+([,.;:!?])/g, '$1');
  s = s.replace(/([,;:])([^\s\n])/g, '$1 $2');
  s = s.replace(/([.!?]){2,}/g, '$1');

  // Capitalize sentence starts cleanly
  s = s.replace(/^([^A-Za-z0-9]*)([a-z])/, (_m, pre, ch) => `${pre}${ch.toUpperCase()}`);
  s = s.replace(/([.!?]\s+)([a-z])/g, (_m, sep, ch) => `${sep}${ch.toUpperCase()}`);

  // Infer missing terminal punctuation & question mark on final sentence when appropriate
  const trimmed = s.trim();
  const hasTerminal = /[.!?]$/.test(trimmed);
  const lastSentenceStart = Math.max(trimmed.lastIndexOf('. '), trimmed.lastIndexOf('! '), trimmed.lastIndexOf('? '));
  const tailSentence = lastSentenceStart >= 0 ? trimmed.slice(lastSentenceStart + 2).trim() : trimmed;
  if (!hasTerminal) {
    if (QUESTION_STARTER_RE.test(tailSentence)) {
      s = `${trimmed}?`;
    } else if (!isBullet && trimmed.split(/\s+/).length >= 3) {
      s = `${trimmed}.`;
    } else {
      s = trimmed;
    }
  } else if (trimmed.endsWith('.') && QUESTION_STARTER_RE.test(tailSentence)) {
    s = `${trimmed.slice(0, -1)}?`;
  }

  return s;
}

function tryExtractSpokenPoints(text) {
  const s = String(text || '').trim();
  if (!s) return null;

  // Case 1: explicit "point one ... point two ..." or "number one ... number two ..." or "bullet ..."
  const explicitMarker = /\b(?:(?:point|number|item|step)\s+(?:one|two|three|four|five|six|seven|eight|1|2|3|4|5|6|7|8)|bullet(?:\s+point)?)\b/gi;
  const matches = [...s.matchAll(explicitMarker)];
  if (matches.length >= 2) {
    const firstIdx = matches[0].index ?? 0;
    const lead = s.slice(0, firstIdx).replace(/[:.,\s]+$/, '').trim();
    const items = [];
    for (let i = 0; i < matches.length; i++) {
      const start = (matches[i].index ?? 0) + matches[i][0].length;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? s.length) : s.length;
      const body = s.slice(start, end).replace(/^[:.,\s-]+/, '').replace(/[,\s]+$/, '').trim();
      if (body) items.push(polishSentence(body, { isBullet: true }));
    }
    if (items.length >= 2) {
      const bullets = items.map((it) => `• ${it}`).join('\n');
      return lead ? `${polishSentence(lead, { isBullet: true })}:\n${bullets}` : bullets;
    }
  }

  // Case 2: ordinal sequence ("First, ... Second, ... Third, ...")
  const ordMarker = /(?:^|[.!?\n]\s*|\s+)(firstly|first|secondly|second|thirdly|third|fourthly|fourth|fifthly|fifth|finally|lastly)(?=[\s,:-]+[A-Za-z])/gi;
  const ordMatches = [...s.matchAll(ordMarker)];
  if (ordMatches.length >= 2 && /\b(firstly|first)\b/i.test(ordMatches[0][1])) {
    const firstOrdIdx = (ordMatches[0].index ?? 0);
    const lead = s.slice(0, firstOrdIdx).replace(/[:.,\s]+$/, '').trim();
    const items = [];
    for (let i = 0; i < ordMatches.length; i++) {
      const fullMatch = ordMatches[i][0];
      const start = (ordMatches[i].index ?? 0) + fullMatch.length;
      const end = i + 1 < ordMatches.length ? (ordMatches[i + 1].index ?? s.length) : s.length;
      const body = s.slice(start, end).replace(/^[:.,\s-]+/, '').replace(/[,\s]+$/, '').trim();
      if (body) items.push(polishSentence(body, { isBullet: true }));
    }
    if (items.length >= 2) {
      const numbered = items.map((it, idx) => `${idx + 1}. ${it}`).join('\n');
      return lead ? `${polishSentence(lead, { isBullet: true })}:\n${numbered}` : numbered;
    }
  }

  // Case 3: intro phrase ("here are the points / my points are / list:") followed by multi-clause items
  const introMatch = s.match(/^(.*?\b(?:here are (?:the )?(?:key )?points|the points are|key points|action items|steps are|following points)\b)\s*[:.,-]?\s+(.+)$/i);
  if (introMatch) {
    const lead = polishSentence(introMatch[1], { isBullet: true }).replace(/[.!?]+$/, '');
    const parts = introMatch[2]
      .split(/\s*(?:;|,\s*(?:and\s+)?|\.\s+|\band\s+also\s+)\s*/i)
      .map((p) => polishSentence(p, { isBullet: true }))
      .filter((p) => p.length > 1);
    if (parts.length >= 2) {
      return `${lead}:\n${parts.map((p) => `• ${p}`).join('\n')}`;
    }
  }

  return null;
}

export function formatDictatedText(raw) {
  const input = String(raw || '').trim();
  if (!input) return '';

  const literal = spokenLiterals(input);
  if (/^[^\s@]+@[^\s@]+\.[a-z]+$/i.test(literal)) return literal;
  let text = applySpokenCommands(literal);
  text = stripFillersAndCorrections(text);

  // Preserve explicit line/paragraph breaks while formatting each line cleanly
  const paragraphs = text.split(/\n{2,}/);
  const formattedParas = paragraphs.map((para) => {
    const lines = para.split(/\n/).map((line) => line.trim()).filter(Boolean);
    const outLines = [];
    for (const line of lines) {
      const bulleted = tryExtractSpokenPoints(line);
      if (bulleted) {
        outLines.push(bulleted);
      } else {
        outLines.push(polishSentence(line));
      }
    }
    return outLines.join('\n');
  }).filter(Boolean);

  return formattedParas.join('\n\n').trim();
}

export function formatNotesText(raw, title = '') {
  const clean = formatDictatedText(raw);
  if (!clean) return '';

  // Already multi-point list? Upgrade bullet glyph to clean Markdown '-'
  if (/^(?:•|\d+\.)\s+/m.test(clean)) {
    const mdBody = clean.replace(/^•\s+/gm, '- ');
    return title ? `# ${title}\n\n${mdBody}` : mdBody;
  }

  // Convert clean sentences into readable Markdown bullet points
  const sentences = clean
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);

  if (sentences.length <= 1) {
    return title ? `# ${title}\n\n- ${clean}` : `- ${clean}`;
  }

  const bullets = sentences.map((s) => `- ${s}`).join('\n');
  return title ? `# ${title}\n\n${bullets}` : bullets;
}

const NOTE_FILLER = /^(?:about|after|based|bring|create|focus|from|give|help|items?|keep|key|keynotes|latest|make|only|notes|points?|please|show|summari[sz]e|summary|text|that|the|their|these|this|what|when|where|which|with|would)$/iu;
const NOTE_KIND = {
  actions: /\b(?:action|owner|assign|follow.up|needs? to|should|will|must|due|todo)\b/i,
  decisions: /\b(?:agreed|approved|chose|decided|decision|rejected|confirmed)\b/i,
  deadlines: /\b(?:deadline|due|by|before|today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  questions: /\?|\b(?:unclear|open question|unknown|need to know)\b/i,
};

export function formatFocusedNotes(raw, focus = '') {
  const words = String(focus).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
  const kind = words.map(word => word.replace(/s?$/, 's')).find(word => Object.hasOwn(NOTE_KIND, word));
  const terms = new Set(words.filter(word => !NOTE_FILLER.test(word) && !Object.hasOwn(NOTE_KIND, word.replace(/s?$/, 's'))));
  const lines = (formatNotesText(raw).match(/[^\n]+/g) || [])
    .map(line => line.replace(/^(?:[-•]|\d+\.)\s+/, '').trim()).filter(Boolean);
  const seen = new Set();
  const ranked = [];
  for (const [index, line] of lines.entries()) {
    const normalized = line.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    const lineWords = new Set(normalized.match(/[\p{L}\p{N}]+/gu) || []);
    const hits = [...terms].filter(term => lineWords.has(term) || lineWords.has(term + 's')).length;
    if ((terms.size && !hits) || (kind && !NOTE_KIND[kind].test(line))) continue;
    ranked.push({ index, line, hits, action: NOTE_KIND.actions.test(line) || NOTE_KIND.decisions.test(line) });
  }
  return ranked.sort((a, b) => b.hits - a.hits || Number(b.action) - Number(a.action))
    .slice(0, 8).sort((a, b) => a.index - b.index).map(({ line }) => `- ${line}`).join('\n');
}

export const CODE_LANGUAGES = [
  ['java', 'Java'], ['python', 'Python'], ['c', 'C'], ['cpp', 'C++'],
  ['javascript', 'JavaScript'], ['typescript', 'TypeScript'],
];

const CODE_TOKENS = {
  'open parenthesis': '(', 'close parenthesis': ')', 'left paren': '(', 'right paren': ')',
  'open paren': '(', 'close paren': ')',
  'open bracket': '[', 'close bracket': ']', 'square brackets': '[]', 'empty brackets': '[]',
  'open brace': '{', 'close brace': '}', 'open curly brace': '{', 'close curly brace': '}',
  'triple equals': '===', 'strict not equal': '!==', 'double equals': '==', 'not equals': '!=', 'not equal': '!=',
  'plus equals': '+=', 'minus equals': '-=', 'times equals': '*=', 'divide equals': '/=',
  'equals': '=', 'less than or equal': '<=', 'greater than or equal': '>=',
  'is less than or equal to': '<=', 'is greater than or equal to': '>=',
  'is less than': '<', 'is greater than': '>', 'is equal to': '==', 'is not equal to': '!=',
  'less than': '<', 'greater than': '>', 'left shift': '<<', 'right shift': '>>',
  'plus plus': '++', 'minus minus': '--', 'increment': '++', 'decrement': '--',
  'plus': '+', 'minus': '-', 'asterisk': '*', 'multiply by': '*', 'times': '*',
  'forward slash': '/', 'divided by': '/', 'modulo': '%', 'percent sign': '%', 'backslash': '\\',
  'semicolon': ';', 'semi colon': ';', 'colon': ':', 'comma': ',', 'dot': '.', 'underscore': '_',
  'hash': '#', 'at sign': '@', 'scope operator': '::', 'method reference': '::',
  'vertical bar': '|', 'ampersand': '&', 'exclamation mark': '!',
  'open angle bracket': '<', 'close angle bracket': '>', 'diamond operator': '<>',
};

const CODE_NUMBERS = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5',
  six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
};

const LANGUAGE_TOKENS = {
  java: {
    'public static void main': 'public static void main(String[] args)',
    'system dot out dot print line': 'System.out.println',
    'system dot out dot println': 'System.out.println',
    'system out print line': 'System.out.println',
    'system out println': 'System.out.println',
    'sysout': 'System.out.println',
    'system dot out dot print': 'System.out.print',
    'system out print': 'System.out.print',
    'system dot in': 'System.in',
    'array list': 'ArrayList',
    'hash map': 'HashMap',
    'hash set': 'HashSet',
    'linked list': 'LinkedList',
    'string builder': 'StringBuilder',
    'string array': 'String[]',
    'int array': 'int[]',
    'at override': '@Override',
    'override annotation': '@Override',
    'throws exception': 'throws Exception',
    'else if': 'else if',
    'logical and': '&&',
    'and and': '&&',
    'logical or': '||',
    'or or': '||',
    'lambda': '->',
    'arrow': '->',
    'null': 'null',
    'true': 'true',
    'false': 'false',
  },
  python: {
    'define function': 'def', 'else if': 'elif', 'self dot': 'self.',
    'true': 'True', 'false': 'False', 'none': 'None',
    'logical and': 'and', 'logical or': 'or', 'arrow': '->',
  },
  c: {
    'hash include': '#include', 'standard i o dot h': 'stdio.h', 'standard lib dot h': 'stdlib.h',
    'string dot h': 'string.h', 'print f': 'printf', 'scan f': 'scanf',
    'else if': 'else if', 'logical and': '&&', 'logical or': '||', 'arrow': '->',
  },
  cpp: {
    'hash include': '#include', 'i o stream': 'iostream',
    'standard out': 'std::cout', 'c out': 'std::cout', 'c in': 'std::cin',
    'standard end line': 'std::endl', 'end line': 'std::endl',
    'using namespace standard': 'using namespace std;',
    'else if': 'else if', 'logical and': '&&', 'logical or': '||', 'arrow': '->',
  },
  javascript: {
    'console dot log': 'console.log', 'console log': 'console.log',
    'arrow function': '=>', 'arrow': '=>', 'else if': 'else if',
    'logical and': '&&', 'logical or': '||',
  },
  typescript: {
    'console dot log': 'console.log', 'console log': 'console.log',
    'arrow function': '=>', 'arrow': '=>', 'else if': 'else if',
    'logical and': '&&', 'logical or': '||',
  },
};

function toCamel(words) {
  return words.map((w, i) => i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()).join('');
}

function toPascal(words) {
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('');
}

function applySpokenIdentifiers(text) {
  const stopWords = new Set([
    'equals', 'equal', 'double', 'triple', 'not', 'greater', 'less', 'than',
    'is', 'in', 'to', 'of', 'with', 'from', 'and', 'or', 'open', 'close',
    'left', 'right', 'semicolon', 'colon', 'comma', 'dot', 'plus', 'minus',
    'times', 'asterisk', 'divided', 'modulo', 'percent', 'hash', 'at',
    'new', 'return', 'then', 'if', 'else', 'for', 'while', 'switch',
    'public', 'private', 'protected', 'static', 'final', 'void', 'int',
    'string', 'boolean', 'double', 'float', 'long', 'class', 'interface', 'extends', 'implements'
  ]);
  const applyCase = (rawChunk, fn) => {
    const parts = rawChunk.trim().split(/\s+/);
    const picked = [];
    const rest = [];
    for (let i = 0; i < parts.length; i++) {
      const clean = parts[i].toLowerCase().replace(/[^a-z0-9]/g, '');
      if (i > 0 && (stopWords.has(clean) || picked.length >= 3)) {
        rest.push(...parts.slice(i));
        break;
      }
      if (clean) picked.push(clean);
    }
    return (picked.length ? fn(picked) : '') + (rest.length ? ' ' + rest.join(' ') : '');
  };

  const declStop = new Set(['open', 'extends', 'implements', 'throws', 'new', 'semicolon', 'colon']);
  const joinDeclPascal = (_m, kw, chunk) => {
    const words = chunk.trim().split(/\s+/);
    const nameParts = [];
    const rest = [];
    for (let i = 0; i < words.length; i++) {
      const clean = words[i].toLowerCase().replace(/[^a-z0-9]/g, '');
      if (i > 0 && (declStop.has(clean) || nameParts.length >= 3)) {
        rest.push(...words.slice(i));
        break;
      }
      if (clean) nameParts.push(clean);
    }
    const pascal = nameParts.length ? toPascal(nameParts) : '';
    return `${kw} ${pascal}${rest.length ? ' ' + rest.join(' ') : ''}`;
  };

  return String(text || '')
    .replace(/\b(class|interface|enum)\s+([A-Za-z][A-Za-z0-9]*(?:\s+[A-Za-z0-9]+){0,3})/gi, joinDeclPascal)
    .replace(/\bcamel\s+case\s+([A-Za-z0-9]+(?:\s+[A-Za-z0-9]+){0,4})/gi, (_m, chunk) => applyCase(chunk, toCamel))
    .replace(/\bpascal\s+case\s+([A-Za-z0-9]+(?:\s+[A-Za-z0-9]+){0,4})/gi, (_m, chunk) => applyCase(chunk, toPascal))
    .replace(/\bsnake\s+case\s+([A-Za-z0-9]+(?:\s+[A-Za-z0-9]+){0,4})/gi, (_m, chunk) => applyCase(chunk, (w) => w.map(x => x.toLowerCase()).join('_')))
    .replace(/\bconstant\s+case\s+([A-Za-z0-9]+(?:\s+[A-Za-z0-9]+){0,4})/gi, (_m, chunk) => applyCase(chunk, (w) => w.map(x => x.toUpperCase()).join('_')));
}

function polishJavaTypesAndKeywords(line) {
  return line
    .replace(/\bstring\b(?=\s*(?:\[\]|\w+\s*[=;,)]|>))/g, 'String')
    .replace(/\b(?:public|private|protected|static|final|abstract)\s+([a-z][A-Za-z0-9_]*)\b/g, (m) => m)
    .replace(/\b(class|interface|enum)\s+([a-z][a-z0-9_]*)\b/g, (_m, kw, name) => `${kw} ${name[0].toUpperCase()}${name.slice(1)}`)
    .replace(/\bpublic static void main\(String\[\] args\)\s*\(\s*\)/g, 'public static void main(String[] args)')
    .replace(/\bSystem\.out\.println\s+(?=[A-Za-z0-9"'])/g, 'System.out.println(')
    .replace(/([a-zA-Z0-9_)\]"'])\s*([!=<>]=|[+\-*/%]=|&&|\|\||->|=>|\+|-|\*|<|>)\s*([a-zA-Z0-9_(\["'])/g, '$1 $2 $3');
}

function shouldEndWithSemicolon(line, language) {
  if (!line || language === 'python') return false;
  if (/[{};:,\[\(]$/.test(line)) return false;
  if (language === 'java' && /^(?:import|package)\b/.test(line)) return true;
  if (/^(?:\/\/|\/\*|\*|#|@|import\b|package\b|public\s+(?:class|interface|enum)|(?:private|protected)?\s*(?:class|interface|enum)\b|if\b|else\b|for\b|while\b|switch\b|try\b|catch\b|finally\b)/.test(line)) {
    return false;
  }
  if (/^(?:return\b|break$|continue$|throw\b|int\b|long\b|double\b|float\b|boolean\b|char\b|String\b|var\b|const\b|let\b|System\.out\.print)/.test(line)) {
    return true;
  }
  return /[A-Za-z0-9_\)\]"']$/.test(line) && /=|\+\+|--|\([^)]*\)$/.test(line);
}

export function reformatCode(rawCode, language = 'java') {
  const src = String(rawCode || '').replace(/\r\n/g, '\n');
  if (!src.trim()) return '';

  if (language === 'python') {
    return src.trimEnd();
  }

  // Brace-based languages (Java first, plus C, C++, JS, TS): split multi-statement inline tokens cleanly
  const literals = [];
  const masked = src.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, value => {
    literals.push(value);
    return '\uE000' + (literals.length - 1) + '\uE001';
  });
  let parens = 0;
  const expanded = masked
    .replace(/\s*\{\s*/g, ' {\n')
    .replace(/\s*\}\s*/g, '\n}\n')
    .replace(/[()]|;[^\S\n]*/g, token => {
      if (token === '(') parens++;
      else if (token === ')') parens = Math.max(0, parens - 1);
      else if (!parens) return ';\n';
      return token;
    });

  const rawLines = expanded.split('\n');
  const out = [];
  let level = 0;

  for (let rawLine of rawLines) {
    let trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (language === 'java') {
      trimmed = polishJavaTypesAndKeywords(trimmed);
      // Close missing println paren if user spoke "system out println hello" without closing paren
      if (/^System\.out\.println\([^)]*$/.test(trimmed)) trimmed = `${trimmed})`;
      // Clean accidental double spaces inside generics/headers
      trimmed = trimmed.replace(/\s+\(/g, (m, off) => /\b(?:if|for|while|switch|catch)$/.test(trimmed.slice(0, off)) ? ' (' : '(');
    }

    if (trimmed.startsWith('}')) {
      level = Math.max(0, level - 1);
    }
    const trailingLiteral = trimmed.match(/\uE000(\d+)\uE001$/);
    const endsInComment = trailingLiteral && literals[trailingLiteral[1]].startsWith('/');
    const statement = trimmed.replace(/\uE000\d+\uE001/g, '"literal"');
    if (!endsInComment && shouldEndWithSemicolon(statement, language)) {
      trimmed = `${trimmed};`;
    }

    // Merge "} \n else {" onto clean "} else {"
    if (out.length && /^\s*\}$/.test(out[out.length - 1]) && /^(?:else|catch|finally)\b/.test(trimmed)) {
      out[out.length - 1] = `${out[out.length - 1]} ${trimmed}`;
    } else {
      out.push(`${'    '.repeat(level)}${trimmed}`);
    }

    const opens = (trimmed.match(/\{/g) || []).length;
    const closes = (trimmed.match(/\}/g) || []).length - (trimmed.startsWith('}') ? 1 : 0);
    level = Math.max(0, Math.min(16, level + opens - closes));
  }

  return out.join('\n').replace(/\uE000(\d+)\uE001/g, (_, index) => literals[index]);
}

export function mergeCodeContinuation(existingCode, nextChunk, language = 'java') {
  const prev = String(existingCode || '').trimEnd();
  const next = String(nextChunk || '').trimEnd();
  if (!prev) return reformatCode(next, language);
  if (!next) return reformatCode(prev, language);
  return reformatCode(`${prev}\n${next}`, language);
}

export function formatDictatedCode(raw, language = 'java', { existingCode = '' } = {}) {
  const pre = String(raw || '').trim()
    .split(/(\bopen (?:double )?quote\b[\s\S]*?(?:\bclose (?:double )?quote\b|$)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/gi)
    .map((part, index) => index % 2 ? part : applySpokenIdentifiers(part)).join('')
    .replace(/^(?:#include\s+<|include\s+)/i, language === 'c' || language === 'cpp' ? '#include <' : '$&');
  const replacements = {
    ...CODE_NUMBERS,
    ...CODE_TOKENS,
    ...LANGUAGE_TOKENS[language]
  };
  const phrases = Object.keys(replacements).sort((a, b) => b.length - a.length).join('|');
  const tokens = new RegExp(String.raw`"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(open (?:double )?quote|close (?:double )?quote|new line|indent|dedent|${phrases})\b`, 'gi');
  const lines = [];
  let level = 0;
  let line = '';
  let quoted = false;
  const flush = (explicitIndent = false) => {
    let content = line.trim().replace(/^(#include\s+<)\s*([^>]*?)\s*>$/, '$1$2>');
    const pythonSuite = language === 'python' && /^(?:async\s+)?(?:def|class|if|elif|else|for|while|try|except|finally|with|match|case)\b/.test(content);
    if (pythonSuite && !/:\s*(?:#.*)?$/.test(content) && !/:\s+\S/.test(content)) content += ':';
    lines.push(content ? `${'    '.repeat(level)}${content}` : '');
    if (pythonSuite && content.endsWith(':') && !explicitIndent) level = Math.min(16, level + 1);
    line = '';
  };
  const source = pre.replace(/\r?\n/g, ' new line ');
  let inferredIndent = false;
  let offset = 0;
  for (const match of source.matchAll(tokens)) {
    line += source.slice(offset, match.index);
    offset = match.index + match[0].length;
    const word = match[0].toLowerCase();
    if (!quoted && /^["']/.test(match[0])) {
      line += match[0];
    } else if (word.startsWith('close ') && word.endsWith('quote') && quoted) {
      line = line.trimEnd() + '"';
      quoted = false;
    } else if (quoted) {
      line += match[0];
    } else if (word.startsWith('open ') && word.endsWith('quote')) {
      line += '"';
      offset += source[offset] === ' ' ? 1 : 0;
      quoted = true;
    } else if (word === 'new line') {
      const previous = level;
      flush();
      inferredIndent = level > previous;
    } else if (word === 'indent' || word === 'dedent') {
      if (line.trim()) flush(true);
      if (!(word === 'indent' && inferredIndent)) level = Math.max(0, Math.min(16, level + (word === 'indent' ? 1 : -1)));
      inferredIndent = false;
    } else {
      const explicitMain = word === 'public static void main' && /^\s*(?:\(|open paren(?:thesis)?\b)/i.test(source.slice(offset));
      const token = explicitMain ? 'public static void main' : replacements[word];
      if (/^[)\]}.,;:_]$/.test(token) || /^[([]$/.test(token) && !/\b(?:if|while|for|switch)\s*$/i.test(line)) line = line.trimEnd();
      line += token;
      if (/^[([._]$/.test(token) && source[offset] === ' ') offset++;
    }
  }
  line += source.slice(offset);
  if (line.trim()) flush();

  const candidate = lines.join('\n');
  if (existingCode && String(existingCode).trim()) {
    return mergeCodeContinuation(existingCode, candidate, language);
  }
  return reformatCode(candidate, language);
}

export async function checkDictatedCode(code, language) {
  if (!['java', 'python'].includes(language)) return true;
  const { parser } = language === 'java' ? await import('@lezer/java') : await import('@lezer/python');
  const parses = source => {
    const cursor = parser.parse(source).cursor();
    do {
      if (cursor.type.isError) return false;
    } while (cursor.next());
    return true;
  };
  if (language === 'python') return parses(code);
  return parses(code) || parses('class DictatedCode {\n' + code + '\n}') ||
    parses('class DictatedCode { void snippet() {\n' + code + '\n} }');
}
