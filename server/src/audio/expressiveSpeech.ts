export interface SpeechPhrase {
  text: string;
  rate: number;
  gain: number;
  pauseMs: number;
  fade: boolean;
  deliveryTag?: string;
}
const deliveries = [
    { tags: 'happy|excited|joyful|cheerful|delighted|playful|amused|optimistic|hopeful|proud|confident|grateful|affectionate|loving|romantic|relieved|content|peaceful|enthusiastic|triumphant|celebratory|gentle happiness|quiet happiness|smiling|suddenly excited|overjoyed|celebratory|bright ending', rate: 1.08, gain: 1.07 },
    { tags: 'sad|deeply sad|heartbroken|disappointed|lonely|hopeless|depressed|melancholic|regretful|guilty|ashamed|embarrassed|defeated|emotionally exhausted|exhausted|overwhelmed|bittersweet|nostalgic|dreamy|resigned|holding back tears|quietly proud|emotionally moved|touched', rate: 0.91, gain: 0.84 },
    { tags: 'warm|empathetic|compassionate|understanding|reassuring|comforting|gentle|tender|patient|concerned|sympathetic|protective|encouraging|supportive|non-judgmental|calmly reassuring|softly comforting|emotionally present|reassuringly professional|soft-spoken|softly|quietly|soft ending', rate: 0.95, gain: 0.90 },
    { tags: 'surprised|shocked|astonished|amazed|confused|curious|intrigued|skeptical|incredulous|questioning|realization|playfully curious|excitedly explaining|briskly|quickly|rapidly', rate: 1.07, gain: 1.02 },
    { tags: 'afraid|fearful|anxious|nervous|worried|panicked|terrified|uneasy|tense|distressed|desperate|vulnerable|shaky|trying to stay calm|quietly frightened|frustrated|annoyed|irritated|angry|furious|resentful|bitter|jealous|envious|firmly|emphatically|strong emphasis|loudly|shouting|yelling|projecting voice', rate: 1.03, gain: 1.10 },
    { tags: 'uncertain|hesitant|thoughtful|hesitantly|slow|slowly|very slowly|carefully|deliberately|contemplative|introspective|philosophical|uncertain but hopeful', rate: 0.89, gain: 0.91 },
    { tags: 'whispering|soft whisper|very quiet|under the breath|almost inaudibly|quietly muttering|breathy|airy voice', rate: 0.93, gain: 0.50 },
    { tags: 'neutral|calm|composed|focused|attentive|serious|professional|formal|assertive|authoritative|analytical|objective|respectful|calm authority|normal volume|clear voice|resonant voice|calm steady voice|determined|resolute|conversational|conversationally|naturally|casually|fluently|casually friendly|playfully sarcastic|sarcastic|dry humor|teasing|flirtatious|lighthearted|cheeky|shy|bashful|awkward|amused disbelief|deadpan|gentle disagreement|politely declining', rate: 1, gain: 1 },
];
const delivery = new Map(deliveries.flatMap(({ tags, rate, gain }) => tags.split('|').map(tag => [tag, { rate, gain }] as const)));
const pauses = new Map(Object.entries({ 'short pause': 220, pause: 400, 'long pause': 800, 'dramatic pause': 1050,
    'thoughtful pause': 450, hesitation: 200, 'brief silence': 240 }));
const fades = new Set(['voice fading', 'voice trails off', 'trails off emotionally', 'slowly trailing off', 'trailing off']);
function* annotations(text: string) {
    for (let start = text.indexOf('['); start !== -1;) {
        let end = start + 1, depth = 1, nested = false;
        while (end < text.length && depth && !/[\r\n]/.test(text[end])) {
            if (text[end] === '[') {
                depth++;
                nested = true;
            }
            if (text[end] === ']')
                depth--;
            end++;
        }
        yield { start, end, tags: depth || nested ? '' : text.slice(start + 1, end - 1) };
        start = text.indexOf('[', end);
    }
}
/** Bracketed speech metadata never becomes audible dialogue. */
export function withoutSpeechAnnotations(text: string) {
    let plain = '', offset = 0;
    for (const block of annotations(text)) {
        plain += text.slice(offset, block.start) + ' ';
        offset = block.end;
    }
    return (plain + text.slice(offset)).replace(/\]/g, '');
}
export function parseExpressiveSpeech(text: string, intensity = 0.65) {
    const amount = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0.65;
    const phrases: SpeechPhrase[] = [];
    let rate = 1, gain = 1, pauseMs = 0, fade = false, start = 0, pending = '';
    let deliveryTag: string | undefined;
    const append = () => {
        const words = pending.replace(/\]/g, '').replace(/\s+/g, ' ').trim();
        if (words) {
            phrases.push({ text: words, rate, gain, pauseMs, fade, deliveryTag });
            pauseMs = 0;
            fade = false;
        }
        pending = '';
    };
    for (const block of annotations(text)) {
        const tags = block.tags.toLowerCase().split(/[,;]/).map(tag => tag.trim());
        pending += text.slice(start, block.start) + ' ';
        start = block.end;
        const changes = tags.flatMap(tag => delivery.has(tag) ? [delivery.get(tag)!] : []);
        if (!changes.length && !tags.some(tag => pauses.has(tag) || fades.has(tag) || emphasis.test(tag)))
            continue;
        append();
        if (changes.length) {
            deliveryTag = tags.find(tag => delivery.has(tag));
            rate = 1 + amount * changes.reduce((sum, style) => sum + style.rate - 1, 0) / changes.length;
            gain = 1 + amount * changes.reduce((sum, style) => sum + style.gain - 1, 0) / changes.length;
        }
        for (const tag of tags) {
            pauseMs = Math.max(pauseMs, pauses.get(tag) ?? 0);
            fade ||= fades.has(tag);
            if (emphasis.test(tag))
                gain = Math.min(1.12, gain + amount * 0.10);
        }
    }
    pending += text.slice(start);
    append();
    return phrases;
}
const emphasis = /^(?:(?:emphasize|stress):\s*\p{L}[\p{L}\s'-]*|gentle emphasis)$/u;
const small = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
    'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function integerWords(n: number): string {
    if (n < 20)
        return small[n];
    if (n < 100)
        return tens[Math.floor(n / 10)] + (n % 10 ? '-' + small[n % 10] : '');
    const scale = n < 1000 ? 100 : n < 1_000_000 ? 1000 : 1_000_000;
    const word = scale === 100 ? 'hundred' : scale === 1000 ? 'thousand' : 'million';
    return integerWords(Math.floor(n / scale)) + ' ' + word + (n % scale ? ' ' + integerWords(n % scale) : '');
}
function numberWords(value: string): string {
    const [whole, fraction] = value.replace(/,/g, '').split('.');
    return integerWords(Number(whole)) + (fraction ? ' point ' + [...fraction].map(d => small[Number(d)]).join(' ') : '');
}
export function pronunciation(text: string, dictionary: Readonly<Record<string,string>> = {}, locale = 'en-IN') {
    if (/\p{Script=Telugu}/u.test(text))
        return text;
    const abbreviations: Record<string,string> = { AI: 'A.I.', UI: 'U.I.', API: 'A.P.I.', CPU: 'C.P.U.', HTML: 'H.T.M.L.', ...dictionary };
    return text
        .replace(/\b[\p{L}][\p{L}'’-]*\b/gu, word => Object.prototype.hasOwnProperty.call(abbreviations, word) ? abbreviations[word] : word)
        .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (written, a, b, year) => {
        const monthFirst = locale.toLowerCase() === 'en-us';
        const month = Number(monthFirst ? a : b);
        const day = Number(monthFirst ? b : a);
        const date = new Date(Date.UTC(Number(year), month - 1, day));
        if (date.getUTCDate() !== day || date.getUTCMonth() !== month - 1)
            return written;
        const label = date.toLocaleString('en', { month: 'long', timeZone: 'UTC' });
        return (monthFirst ? label + ' ' + integerWords(day) : integerWords(day) + ' ' + label) + ', ' + numberWords(year);
    })
        .replace(/\b(\d{1,2}):([0-5]\d)\s*([ap])\.?m\b/gi, (written, h, m, meridiem) => {
        const hour = Number(h), minute = Number(m);
        if (!hour || hour > 12)
            return written;
        return integerWords(hour) + (minute ? (minute < 10 ? ' oh ' : ' ') + integerWords(minute) : '') + ' ' + meridiem.toUpperCase() + '.M.';
    })
        .replace(/₹\s*(\d+(?:,\d+)*(?:\.\d+)?)/g, (_, value) => numberWords(value) + ' rupees')
        .replace(/\b(\d+(?:\.\d+)?)\s*%/g, (_, value) => numberWords(value) + ' percent')
        .replace(/(?<![\p{L}\d.\/:+-])\d{1,7}(?![\p{L}\d\/:]|\.\d)/gu, value => value.startsWith('0') && value.length > 1 ? value : numberWords(value))
        .replace(/\b((?:[A-Z]\.){2,})\.(?!\.)/g, '$1');
}
export function sentenceDelivery(phrase: SpeechPhrase, sentence: string, intensity: number): SpeechPhrase {
    if (phrase.deliveryTag) return phrase;
    const cues: [RegExp, string][] = [
        [/^(?:congratulations|we did it|you did it|great news|that['’]s fantastic|శుభాకాంక్షలు)(?:[!,.\s]|$)/iu, 'excited'],
        [/^(?:i['’]m sorry (?:for|to hear)|that sounds (?:hard|painful))(?:[!,.\s]|$)/iu, 'sad'],
        [/^(?:i['’]m here for you|take your time|it['’]s okay|పరవాలేదు)(?:[!,.\s]|$)/iu, 'reassuring'],
        [/^(?:wait, really|oh wow|really\?|నిజంగా\?)/iu, 'surprised'],
    ];
    const tag = cues.find(([pattern]) => pattern.test(sentence.trim()))?.[1];
    if (!tag) return phrase;
    const style = delivery.get(tag)!;
    const amount = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0.65;
    return { ...phrase, deliveryTag: tag, rate: phrase.rate * (1 + amount * (style.rate - 1)),
        gain: phrase.gain * (1 + amount * (style.gain - 1)) };
}

// Onset, middle and final pitch offsets in semitones, in delivery-group order.
const contours = [[1, 3, 0], [0, -1, -3], [0, 0.8, -1.5], [0, 2, 3], [0, 1.5, -1], [0, 0.4, -1.7]];
function contourAudio(samples: Float32Array, tag: string | undefined, amount: number) {
    const curve = contours[deliveries.findIndex(style => tag && style.tags.split('|').includes(tag))];
    if (!curve || !amount || samples.length < 2) return samples;
    const minStep = 2 ** (Math.min(0, ...curve) * amount / 12);
    const out = new Float32Array(Math.ceil(samples.length / minStep) + 1);
    let written = 0;
    for (let pos = 0; pos < samples.length;) {
        const progress = 2 * pos / samples.length;
        const segment = Math.min(1, Math.floor(progress));
        const pitch = curve[segment] + (curve[segment + 1] - curve[segment]) * (progress - segment);
        const base = Math.floor(pos);
        out[written++] = samples[base] + (samples[Math.min(base + 1, samples.length - 1)] - samples[base]) * (pos - base);
        pos += 2 ** (pitch * amount / 12);
    }
    return out.subarray(0, written);
}

export function shapeSpeechAudio(samples: Float32Array, sampleRate: number, phrase: SpeechPhrase, intensity = 0.65) {
    samples = contourAudio(samples, phrase.deliveryTag, Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0.65);
    if (!phrase.pauseMs && phrase.gain === 1 && !phrase.fade)
        return samples;
    const leading = Math.round(sampleRate * phrase.pauseMs / 1000);
    const out = new Float32Array(leading + samples.length);
    const fadeLength = phrase.fade ? Math.min(samples.length, sampleRate * 0.22) : 0;
    for (let i = 0; i < samples.length; i++) {
        const tail = fadeLength && i >= samples.length - fadeLength ? (samples.length - i) / fadeLength : 1;
        out[leading + i] = Math.max(-1, Math.min(1, samples[i] * phrase.gain * tail));
    }
    return out;
}
