import { readdir, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { homedir, platform } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fastInstalledApps } from './installed.js';

const execFileAsync = promisify(execFile);
const IS_WIN = platform() === 'win32';

export interface SpotlightItem {
  kind: 'app' | 'file' | 'folder';
  name: string;
  subtitle: string;
  path: string;
  ext?: string;
}

export interface SpotlightSearchResult {
  query: string;
  searchTerm: string;
  wantsAllFiles: boolean;
  looksLikeQuestion: boolean;
  apps: SpotlightItem[];
  files: SpotlightItem[];
}

interface IndexedEntry {
  kind: 'file' | 'folder';
  name: string;
  lower: string;
  compact: string;
  ext: string;
  folderLabel: string;
  path: string;
  mtimeMs: number;
}

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.cache',
  '.venv',
  'venv',
  'dist',
  'build',
  '__pycache__',
  '$recycle.bin',
  'system volume information',
  'appdata',
  'release',
  '.release-app',
  'video',
  '.test-temp',
  'logs',
  'tmp',
]);

const FILE_INDEX_TTL_MS = 60_000;
let cachedFiles: { at: number; items: IndexedEntry[] } | null = null;
let indexingPromise: Promise<IndexedEntry[]> | null = null;

function candidateSearchRoots(): { label: string; dir: string }[] {
  const home = homedir();
  const raw: { label: string; dir: string }[] = [
    { label: 'Workspace', dir: process.cwd() },
    { label: 'Desktop', dir: path.join(home, 'OneDrive', 'Desktop') },
    { label: 'Desktop', dir: path.join(home, 'Desktop') },
    { label: 'Documents', dir: path.join(home, 'OneDrive', 'Documents') },
    { label: 'Documents', dir: path.join(home, 'Documents') },
    { label: 'Downloads', dir: path.join(home, 'Downloads') },
    { label: 'Pictures', dir: path.join(home, 'OneDrive', 'Pictures') },
    { label: 'Pictures', dir: path.join(home, 'Pictures') },
    { label: 'Videos', dir: path.join(home, 'Videos') },
    { label: 'Music', dir: path.join(home, 'Music') },
  ];
  const seen = new Set<string>();
  return raw.filter((item) => {
    const norm = path.resolve(item.dir).toLowerCase();
    if (seen.has(norm)) return false;
    seen.add(norm);
    return true;
  });
}

async function buildFileIndex(): Promise<IndexedEntry[]> {
  const roots = candidateSearchRoots();
  const entries: IndexedEntry[] = [];
  const seenPaths = new Set<string>();
  const MAX_TOTAL = 4500;

  async function walkDir(dir: string, label: string, depth: number): Promise<void> {
    if (depth > 3 || entries.length >= MAX_TOTAL) return;
    let items;
    try {
      items = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    const subDirs: { full: string; subLabel: string }[] = [];
    for (const ent of items) {
      if (entries.length >= MAX_TOTAL) break;
      if (!ent.name || ent.name.startsWith('.') || ent.name.startsWith('~')) continue;
      const lower = ent.name.toLowerCase();
      if (ent.isDirectory() && SKIP_DIRS.has(lower)) continue;

      const full = path.join(dir, ent.name);
      const norm = full.toLowerCase();
      if (seenPaths.has(norm)) continue;
      seenPaths.add(norm);

      const isDir = ent.isDirectory();
      const ext = isDir ? '' : path.extname(lower);
      entries.push({
        kind: isDir ? 'folder' : 'file',
        name: ent.name,
        lower,
        compact: lower.replace(/[^a-z0-9.]+/g, ''),
        ext,
        folderLabel: label,
        path: full,
        mtimeMs: 0,
      });
      if (isDir && depth < 3) {
        subDirs.push({ full, subLabel: `${label}/${ent.name}` });
      }
    }

    if (subDirs.length > 0 && entries.length < MAX_TOTAL) {
      await Promise.all(subDirs.map((sub) => walkDir(sub.full, sub.subLabel, depth + 1)));
    }
  }

  await Promise.all(roots.map((r) => walkDir(r.dir, r.label, 0)));
  cachedFiles = { at: Date.now(), items: entries };
  return entries;
}

async function getIndexedFiles(): Promise<IndexedEntry[]> {
  if (cachedFiles) {
    if (Date.now() - cachedFiles.at >= FILE_INDEX_TTL_MS && !indexingPromise) {
      indexingPromise = buildFileIndex().finally(() => {
        indexingPromise = null;
      });
    }
    return cachedFiles.items;
  }
  if (!indexingPromise) {
    indexingPromise = buildFileIndex().finally(() => {
      indexingPromise = null;
    });
  }
  return Promise.race([
    indexingPromise,
    new Promise<IndexedEntry[]>((resolve) => setTimeout(() => resolve([]), 320)),
  ]);
}

const FILE_QUERY_PATTERNS = [
  /^(?:please\s+)?(?:bring|show|list|get|find|locate|give|search)(?:\s+me)?\s+(?:the\s+)?(?:names?|list)?\s*(?:of\s+)?all\s+(?:the\s+)?files?(?:\s+(?:with|named|called|matching|containing|like|for))?\s+(.+)$/i,
  /^(?:all|every)\s+(?:the\s+)?files?\s*(?:with|named|called|matching|containing|like|for)?\s+(.+)$/i,
  /^(?:find|locate|search|list|show)\s+(?:all\s+)?(?:the\s+)?(?:files?|folders?|docs?|documents?|apps?)\s*(?:with|named|called|matching|containing|for)?\s+(.+)$/i,
];

const QUESTION_START_RE =
  /^(?:what|why|how|who|whom|whose|when|where|which|can|could|would|should|will|is|are|was|were|do|does|did|explain|tell\s+me|help\s+me|summarize|write|create|build|fix|debug|compare|define|difference|meaning|meaning\s+of)\b/i;

export function parseSpotlightIntent(rawQuery: string): {
  query: string;
  searchTerm: string;
  wantsAllFiles: boolean;
  looksLikeQuestion: boolean;
} {
  const query = String(rawQuery || '').trim();
  if (!query) {
    return { query: '', searchTerm: '', wantsAllFiles: false, looksLikeQuestion: false };
  }

  for (const re of FILE_QUERY_PATTERNS) {
    const match = query.match(re);
    if (match?.[1]) {
      const cleaned = match[1].trim().replace(/^['"]|['"]$/g, '');
      if (cleaned) {
        return {
          query,
          searchTerm: cleaned,
          wantsAllFiles: true,
          looksLikeQuestion: false,
        };
      }
    }
  }

  const words = query.split(/\s+/).filter(Boolean);
  const hasFileExt = /\.[a-z0-9]{2,5}$/i.test(query);
  const looksLikeQuestion =
    !hasFileExt &&
    (query.endsWith('?') ||
      QUESTION_START_RE.test(query) ||
      words.length >= 4);

  return {
    query,
    searchTerm: query.replace(/^['"]|['"]$/g, ''),
    wantsAllFiles: false,
    looksLikeQuestion,
  };
}

function scoreMatch(candidateLower: string, candidateCompact: string, needleLower: string, needleCompact: string): number {
  if (!needleLower) return 0;
  if (candidateLower === needleLower) return 100;
  if (needleCompact.length >= 4 && candidateCompact === needleCompact) return 96;
  if (candidateLower.startsWith(needleLower)) return 88;
  const wordBoundary = new RegExp(`(?:^|[\\s._-])${needleLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  if (wordBoundary.test(candidateLower)) return 76;
  if (candidateLower.includes(needleLower)) return 62;
  if (needleCompact.length >= 5 && candidateCompact.includes(needleCompact)) return 46;
  return 0;
}

export async function searchSpotlight(rawQuery: string): Promise<SpotlightSearchResult> {
  const parsed = parseSpotlightIntent(rawQuery);
  const needle = parsed.searchTerm.toLowerCase();
  const compactNeedle = needle.replace(/[^a-z0-9.]+/g, '');
  const extFilter = needle.startsWith('*.') ? needle.slice(1) : (needle.startsWith('.') && needle.length <= 6 ? needle : '');

  if (!needle) {
    return { ...parsed, apps: [], files: [] };
  }

  const [allApps, allEntries] = await Promise.all([
    fastInstalledApps().catch(() => []),
    getIndexedFiles().catch(() => []),
  ]);

  const scoredApps: { score: number; item: SpotlightItem }[] = [];
  if (!parsed.wantsAllFiles) {
    const cliLike = /^[a-z0-9]+(?:[-_][a-z0-9]+)+$/;
    for (const app of allApps) {
      if (cliLike.test(app.name) && !needle.includes('-') && !needle.includes('_')) continue;
      const appLower = app.name.toLowerCase();
      const s = Math.max(
        scoreMatch(appLower, app.key, needle, compactNeedle),
        app.key === compactNeedle ? 100 : 0
      );
      if (s > 0) {
        scoredApps.push({
          score: s,
          item: {
            kind: 'app',
            name: app.name,
            subtitle: 'Application',
            path: app.path,
          },
        });
      }
    }
    scoredApps.sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length);
  }

  const scoredFiles: { score: number; item: SpotlightItem }[] = [];
  for (const ent of allEntries) {
    let s = 0;
    if (extFilter) {
      if (ent.ext === extFilter) s = 80;
    } else {
      s = scoreMatch(ent.lower, ent.compact, needle, compactNeedle);
      if (!s && ent.kind === 'folder') {
        s = scoreMatch(ent.lower, ent.compact, needle, compactNeedle);
      }
    }
    if (s > 0) {
      const kindBonus = ent.kind === 'file' ? 4 : 0;
      scoredFiles.push({
        score: s + kindBonus,
        item: {
          kind: ent.kind,
          name: ent.name,
          subtitle: ent.folderLabel,
          path: ent.path,
          ext: ent.ext || undefined,
        },
      });
    }
  }

  scoredFiles.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));

  return {
    ...parsed,
    apps: scoredApps.map((x) => x.item),
    files: scoredFiles.map((x) => x.item),
  };
}

export async function openSpotlightTarget(targetPath: string): Promise<{ ok: boolean; error?: string }> {
  const clean = String(targetPath || '').trim();
  if (!clean) return { ok: false, error: 'Missing path' };
  try {
    if (IS_WIN) {
      if (/^shell:/i.test(clean) || /^[a-z0-9+-]+:$/i.test(clean)) {
        await execFileAsync('explorer.exe', [clean], { windowsHide: true, timeout: 4000 });
        return { ok: true };
      }
      await stat(clean);
      await execFileAsync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Start-Process -FilePath "${clean.replace(/"/g, '""')}"`], {
        windowsHide: true,
        timeout: 4000,
      });
      return { ok: true };
    }
    const opener = platform() === 'darwin' ? 'open' : 'xdg-open';
    await execFileAsync(opener, [clean], { timeout: 4000 });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not open target' };
  }
}

export function warmSpotlightIndex(): void {
  void getIndexedFiles().catch(() => {});
}
