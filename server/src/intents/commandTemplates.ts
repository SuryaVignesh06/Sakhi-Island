import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { normalizeSpokenEnglish } from '../audio/transcriptNorm.js';
import { openChrome } from '../tools/chrome.js';

const run = promisify(execFile);

export interface SearchTemplate {
  key: string;
  label: string;
  aliases: string[];
  /** Search URL template containing `{q}` placeholder for URL-encoded query. */
  searchUrl: string;
  /** Optional home URL when opened without a query. */
  homeUrl: string;
}

export const SEARCH_TEMPLATES: SearchTemplate[] = [
  { key: 'youtube', label: 'YouTube', aliases: ['youtube', 'yt'], searchUrl: 'https://www.youtube.com/results?search_query={q}', homeUrl: 'https://www.youtube.com' },
  { key: 'google', label: 'Google', aliases: ['google', 'web'], searchUrl: 'https://www.google.com/search?q={q}', homeUrl: 'https://www.google.com' },
  { key: 'bing', label: 'Bing', aliases: ['bing'], searchUrl: 'https://www.bing.com/search?q={q}', homeUrl: 'https://www.bing.com' },
  { key: 'duckduckgo', label: 'DuckDuckGo', aliases: ['duckduckgo', 'ddg'], searchUrl: 'https://duckduckgo.com/?q={q}', homeUrl: 'https://duckduckgo.com' },
  { key: 'amazon', label: 'Amazon', aliases: ['amazon'], searchUrl: 'https://www.amazon.in/s?k={q}', homeUrl: 'https://www.amazon.in' },
  { key: 'flipkart', label: 'Flipkart', aliases: ['flipkart'], searchUrl: 'https://www.flipkart.com/search?q={q}', homeUrl: 'https://www.flipkart.com' },
  { key: 'github', label: 'GitHub', aliases: ['github', 'git hub'], searchUrl: 'https://github.com/search?q={q}', homeUrl: 'https://github.com' },
  { key: 'wikipedia', label: 'Wikipedia', aliases: ['wikipedia', 'wiki'], searchUrl: 'https://en.wikipedia.org/wiki/Special:Search?search={q}', homeUrl: 'https://en.wikipedia.org' },
  { key: 'reddit', label: 'Reddit', aliases: ['reddit'], searchUrl: 'https://www.reddit.com/search/?q={q}', homeUrl: 'https://www.reddit.com' },
  { key: 'stackoverflow', label: 'Stack Overflow', aliases: ['stack overflow', 'stackoverflow'], searchUrl: 'https://stackoverflow.com/search?q={q}', homeUrl: 'https://stackoverflow.com' },
  { key: 'spotify', label: 'Spotify', aliases: ['spotify'], searchUrl: 'https://open.spotify.com/search/{q}', homeUrl: 'https://open.spotify.com' },
  { key: 'maps', label: 'Google Maps', aliases: ['google maps', 'maps'], searchUrl: 'https://www.google.com/maps/search/{q}', homeUrl: 'https://maps.google.com' },
  { key: 'npm', label: 'npm', aliases: ['npm', 'npmjs'], searchUrl: 'https://www.npmjs.com/search?q={q}', homeUrl: 'https://www.npmjs.com' },
  { key: 'pypi', label: 'PyPI', aliases: ['pypi'], searchUrl: 'https://pypi.org/search/?q={q}', homeUrl: 'https://pypi.org' },
  { key: 'x', label: 'X', aliases: ['x', 'twitter'], searchUrl: 'https://x.com/search?q={q}', homeUrl: 'https://x.com' },
  { key: 'linkedin', label: 'LinkedIn', aliases: ['linkedin'], searchUrl: 'https://www.linkedin.com/search/results/all/?keywords={q}', homeUrl: 'https://www.linkedin.com' },
  { key: 'perplexity', label: 'Perplexity', aliases: ['perplexity'], searchUrl: 'https://www.perplexity.ai/search?q={q}', homeUrl: 'https://www.perplexity.ai' },
  { key: 'leetcode', label: 'LeetCode', aliases: ['leetcode', 'leet code'], searchUrl: 'https://leetcode.com/problemset/?search={q}', homeUrl: 'https://leetcode.com' },
  { key: 'gmail', label: 'Gmail', aliases: ['gmail', 'google mail'], searchUrl: 'https://mail.google.com/mail/u/0/#search/{q}', homeUrl: 'https://mail.google.com' },
  { key: 'chatgpt', label: 'ChatGPT', aliases: ['chatgpt', 'chat gpt'], searchUrl: 'https://chatgpt.com/?q={q}', homeUrl: 'https://chatgpt.com' },
];

const BY_ALIAS = new Map<string, SearchTemplate>();
for (const tpl of SEARCH_TEMPLATES) {
  for (const alias of tpl.aliases) BY_ALIAS.set(alias, tpl);
}
const ALIAS_PATTERN = [...BY_ALIAS.keys()]
  .sort((a, b) => b.length - a.length)
  .map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'))
  .join('|');

const COURTESY_PREFIX = /^(?:(?:please|hey|hi|ok(?:ay)?|sakhi|pls|kindly|just|now|can you|could you|would you|will you)[\s,]+)*/i;
const MULTI_STEP_GUARD = /\b(?:and\s+(?:then\s+)?(?:click|select|open the|subscribe|like|comment|download|scroll|pause|close)|then\s+(?:click|select))\b/i;

export interface SearchTemplateMatch {
  template: SearchTemplate;
  query: string;
  url: string;
  browser?: 'chrome';
}

/**
 * Deterministically resolves "open <site> and search [for] <keyword>",
 * "open Chrome and YouTube", "open Chrome and search <keyword>", or
 * "search [on] <site> for <keyword>" into a direct substituted command/URL.
 * Multi-step browser agent tasks (e.g. "...and click the third") return null.
 */
export function matchSearchTemplate(message: string): SearchTemplateMatch | null {
  const cleaned = normalizeSpokenEnglish(message).trim().replace(COURTESY_PREFIX, '').replace(/[.!?]+$/, '').trim();
  if (!cleaned || cleaned.length > 180 || MULTI_STEP_GUARD.test(cleaned)) return null;

  const direct = cleaned.match(/^(?:open|launch|visit|start|go to)\s+(?:the\s+)?([\w ]+)$/i);
  const site = direct && BY_ALIAS.get(direct[1].toLowerCase());
  if (site?.homeUrl && site.key !== 'spotify') return { template: site, query: '', url: site.homeUrl };

  // Pattern 0A: "open chrome and search (for)? <query>"
  const chromeSearch = cleaned.match(
    /^(?:open|launch|start)\s+(?:google\s+)?chrome(?:\s*(?:,|and|then)\s*|\s+)(?:search(?:\s+(?:for|about))?|google|look\s+up)\s+(.{1,120})$/i,
  );
  if (chromeSearch) {
    const tpl = BY_ALIAS.get('google')!;
    const query = cleanQuery(chromeSearch[1]);
    if (query) {
      return { template: tpl, query, url: tpl.searchUrl.replace('{q}', encodeURIComponent(query)), browser: 'chrome' };
    }
  }

  // Pattern 0B: "open chrome and [open] <site> and search <query>" or "open chrome and <site>"
  const chromeCompound = cleaned.match(
    /^(?:open|launch|start)\s+(?:google\s+)?chrome\s*(?:,|and|then)\s*(?:open|launch|go\s+to|visit|load)?\s*(.+)$/i,
  );
  if (chromeCompound) {
    const tail = chromeCompound[1].trim();
    const nested = matchSearchTemplate(`open ${tail}`);
    if (nested) return { ...nested, browser: 'chrome' };

    const siteKey = tail.toLowerCase().replace(/(?:\.com|\.org|\.in)$/i, '').replace(/\s+/g, ' ').trim();
    const directTpl = BY_ALIAS.get(siteKey);
    if (directTpl) {
      return { template: directTpl, query: '', url: directTpl.homeUrl, browser: 'chrome' };
    }
    if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(tail)) {
      const host = tail.toLowerCase();
      return {
        template: {
          key: host, label: host, aliases: [host],
          searchUrl: `https://www.google.com/search?q=${encodeURIComponent(`site:${host} `)}{q}`,
          homeUrl: `https://${host}`,
        },
        query: '',
        url: `https://${host}`,
        browser: 'chrome',
      };
    }
  }

  // Pattern 0C: "open <site> in chrome"
  const inChrome = cleaned.match(
    new RegExp(`^(?:open|launch|go\\s+to|visit|load)\\s+(?:the\\s+)?(${ALIAS_PATTERN})(?:\\.com|\\.org|\\.in)?\\s+(?:in|on)\\s+(?:google\\s+)?chrome$`, 'i'),
  );
  if (inChrome) {
    const tpl = BY_ALIAS.get(inChrome[1].toLowerCase().replace(/\s+/g, ' '));
    if (tpl) return { template: tpl, query: '', url: tpl.homeUrl, browser: 'chrome' };
  }

  // Pattern 1: "open <site> (and|then|,)? search (for)? <query>"
  // Also handles "go to youtube and search for lofi", "launch google search cats"
  const p1 = cleaned.match(
    new RegExp(
      `^(?:open|launch|go\\s+to|visit|load|start|chrome\\s+open)\\s+(?:the\\s+)?(${ALIAS_PATTERN})(?:\\.com|\\.org|\\.in)?(?:\\s*(?:,|and|then)\\s*|\\s+)(?:search(?:\\s+(?:for|about))?|look\\s+up|find)\\s+(.{1,120})$`,
      'i',
    ),
  );
  if (p1) {
    const tpl = BY_ALIAS.get(p1[1].toLowerCase().replace(/\s+/g, ' '));
    const query = cleanQuery(p1[2]);
    if (tpl && query) {
      return { template: tpl, query, url: tpl.searchUrl.replace('{q}', encodeURIComponent(query)) };
    }
  }

  // Pattern 2: "search (on|in)? <site> (for)? <query>"
  const p2 = cleaned.match(
    new RegExp(
      `^(?:search|look\\s+up|find)(?:\\s+(?:on|in))?\\s+(${ALIAS_PATTERN})(?:\\.com|\\.org|\\.in)?\\s+(?:for|about)?\\s*(.{1,120})$`,
      'i',
    ),
  );
  if (p2) {
    const tpl = BY_ALIAS.get(p2[1].toLowerCase().replace(/\s+/g, ' '));
    const query = cleanQuery(p2[2]);
    if (tpl && query) {
      return { template: tpl, query, url: tpl.searchUrl.replace('{q}', encodeURIComponent(query)) };
    }
  }

  // Pattern 3: "search (for)? <query> (on|in) <site>"
  const p3 = cleaned.match(
    new RegExp(
      `^(?:search|look\\s+up|find)(?:\\s+(?:for|about))?\\s+(.{1,120}?)\\s+(?:on|in)\\s+(${ALIAS_PATTERN})(?:\\.com|\\.org|\\.in)?$`,
      'i',
    ),
  );
  if (p3) {
    const tpl = BY_ALIAS.get(p3[2].toLowerCase().replace(/\s+/g, ' '));
    const query = cleanQuery(p3[1]);
    if (tpl && query) {
      return { template: tpl, query, url: tpl.searchUrl.replace('{q}', encodeURIComponent(query)) };
    }
  }

  // Pattern 4: explicit domain "open <domain.tld> and search [for] <query>"
  const p4 = cleaned.match(
    /^(?:open|go\s+to|visit)\s+([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:\s*(?:,|and|then)\s*|\s+)(?:search(?:\s+(?:for|about))?|find)\s+(.{1,120})$/i,
  );
  if (p4) {
    const host = p4[1].toLowerCase().replace(/^www\./, '');
    const stem = host.split('.')[0];
    const tpl = BY_ALIAS.get(stem) ?? {
      key: stem,
      label: host,
      aliases: [host],
      searchUrl: `https://www.google.com/search?q=${encodeURIComponent(`site:${host} `)}{q}`,
      homeUrl: `https://${host}`,
    };
    const query = cleanQuery(p4[2]);
    if (query) {
      return { template: tpl, query, url: tpl.searchUrl.replace('{q}', encodeURIComponent(query)) };
    }
  }

  return null;
}

function cleanQuery(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\s+(?:please|pls|now|for me)$/i, '')
    .trim();
}

/**
 * Executes an HTTPS URL launch directly through the OS shell/browser handler
 * with substituted command arguments and zero LLM round trips.
 */
export async function executeOpenUrlCommand(url: string, opts: { browser?: 'chrome' } = {}): Promise<void> {
  if (!/^https?:\/\//i.test(url)) throw new Error('Refusing non-HTTP URL template.');
  if (opts.browser === 'chrome') {
    const opened = await openChrome({ url }).catch(() => null);
    if (opened?.ok) return;
  }
  if (process.platform === 'win32') {
    await run(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process $env:SAKHI_OPEN_URL'],
      { windowsHide: true, timeout: 10_000, env: { ...process.env, SAKHI_OPEN_URL: url } },
    );
    return;
  }
  if (process.platform === 'darwin') {
    await run('open', [url], { timeout: 10_000 });
    return;
  }
  await run('xdg-open', [url], { timeout: 10_000 });
}
