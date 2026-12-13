import type { AgentName } from './events';

/**
 * The built-in agents, as the user sees them.
 *
 * One list for every place an agent is named — the Agents page and the chip
 * that shows which agent took a turn — so the same agent never appears under
 * two different names. Titles and tools mirror server/src/agents/registry.ts,
 * which is what actually runs; descriptions say what each one really does.
 */

export interface RosterAgent {
  name: AgentName;
  title: string;
  /** One short line under the name. */
  role: string;
  description: string;
  /** The real tool names it may call. */
  tools: string[];
  capabilities: string[];
  /** Things to try, sent as a message when tapped. */
  examples: string[];
  /** Orb colours. */
  colors: [string, string];
  /** Keywords shown on the chip while it works. */
  meta: string[];
}

export const SAKHI_LEADER = {
  name: 'sakhi',
  title: 'Sakhi',
  role: 'Team Leader',
  description: 'Sakhi chooses the right specialist, reviews competing recommendations, and coordinates the final reply.',
  tools: ['all permitted tools'],
  capabilities: ['Delegation', 'Peer Review', 'Final Decisions'],
  examples: ['Compare my options and recommend the next step'],
  colors: ['#C4A5FF', '#9EEBFF'],
  meta: ['leads', 'delegates', 'reviews'],
} satisfies RosterAgent;

export const DEFAULT_AGENTS = [
  {
    name: 'vision',
    title: 'VISION',
    role: 'Strategy & Reasoning',
    description:
      'Sakhi’s strategic adviser. Compares options, challenges assumptions, and helps plan difficult decisions.',
    tools: ['all tools', 'image', 'create_file', 'ask_user'],
    capabilities: ['Deep Reasoning', 'Strategic Planning', 'Trade-off Analysis'],
    examples: ['Help me plan our product launch roadmap', 'Compare trade-offs between local and cloud inference'],
    colors: ['#FF465B', '#61ADFF'],
    meta: ['orchestrates', 'plans', 'synthesizes'],
  },
  {
    name: 'friday',
    title: 'F.R.I.D.A.Y.',
    role: 'Personal Companion',
    description:
      'Your warm, natural conversational partner for daily check-ins, casual talk, music suggestions, quick reminders, ' +
      'and lighthearted momentum without robotic filler.',
    tools: ['media', 'research', 'memory', 'apps'],
    capabilities: ['Natural Conversation', 'Daily Planning', 'Music & Entertainment', 'Friendly Support'],
    examples: ['Let’s talk about what I should tackle first today', 'Play something relaxing while I focus'],
    colors: ['#FFC270', '#F27122'],
    meta: ['companion', 'daily', 'conversational'],
  },
  {
    name: 'edith',
    title: 'E.D.I.T.H.',
    role: 'Precision Execution & Research',
    description:
      'Calm, laser-organized operational intelligence for desktop automation, browser workflows, web lookup, screen awareness, ' +
      'and accurate file/document organization with strictly verified action reporting.',
    tools: ['desktop', 'browser', 'files', 'filesystem', 'apps', 'research'],
    capabilities: ['Desktop & Window Control', 'File Organization', 'Web Research', 'Screen Capture'],
    examples: ['Find the PDFs in my Downloads folder and organize them', 'What are the tech headlines today?'],
    colors: ['#3B82F6', '#FF7A18'],
    meta: ['desktop', 'retrieval', 'precision'],
  },
  {
    name: 'ultron',
    title: 'ULTRON',
    role: 'Engineering & Systems Intelligence',
    description:
      'Analytical systems architect and debugger. Isolates root causes in logs and codebases, designs clean architectures, ' +
      'refactors bottlenecks, and runs deep engineering analysis.',
    tools: ['terminal', 'filesystem', 'files', 'research', 'create_file'],
    capabilities: ['Code Architecture', 'Root-Cause Debugging', 'Optimization & Review', 'Technical Analysis'],
    examples: ['Inspect why large file uploads are timing out', 'Review this module architecture and propose optimizations'],
    colors: ['#60A5FA', '#1D4ED8'],
    meta: ['engineering', 'debugging', 'architecture'],
  },
  {
    name: 'dume',
    title: 'DUM-E',
    role: 'Lightweight Task Assistant',
    description:
      'Quick, earnest helper for simple single-step local actions like creating folders, opening everyday apps, copying files, ' +
      'or quick reminders. Hands complex work back to Sakhi.',
    tools: ['apps', 'files', 'filesystem', 'clipboard'],
    capabilities: ['Open Apps', 'Create Folders', 'Simple File Moves', 'Quick Reminders'],
    examples: ['Create a folder named College Notes', 'Open Notepad'],
    colors: ['#FFFFFF', '#CBD5E1'],
    meta: ['fast', 'simple', 'local ops'],
  },
] satisfies RosterAgent[];

export const ROSTER: RosterAgent[] = [
  SAKHI_LEADER,
  ...DEFAULT_AGENTS,
  {
    name: 'planner',
    title: 'General',
    role: 'Fallback generalist scope',
    description:
      'Takes every request that does not fit one specialist, and the ones that need several kinds of work at once. ' +
      'It has every tool — including image generation and file creation — so it is never the agent that cannot do the thing.',
    tools: ['all tools', 'image', 'create_file', 'ask_user'],
    capabilities: ['Multi-step tasks', 'Images', 'Documents & files'],
    examples: ['Make a PDF study sheet on TCP handshakes', 'Generate an image of a cozy reading nook'],
    colors: ['#FFB347', '#FF6B00'],
    meta: ['plans', 'any tool'],
  },
  {
    name: 'research',
    title: 'Research',
    role: 'Live web research with citations',
    description:
      'Answers questions that depend on current information. Searches several angles in parallel, reads live news feeds for ' +
      '"what\'s happening" questions, ranks official and primary sources first, checks for copied stories and conflicting numbers, ' +
      'and cites every claim.',
    tools: ['research', 'browser', 'create_file'],
    capabilities: ['Parallel web search', 'Live headlines', 'Cited answers', 'Research dossier'],
    examples: ['What are the tech hot topics today?', 'Compare WebRTC vs WebSockets for a mobile-to-PC app'],
    colors: ['#D7F5E6', '#87C4A5'],
    meta: ['sources', 'reading', 'citations'],
  },
  {
    name: 'browser',
    title: 'Browser',
    role: 'Drives a real browser',
    description:
      'Opens sites, searches, clicks through pages and plays music or video in a browser you can watch — in your own Chrome ' +
      'profile when you pick one.',
    tools: ['browser', 'research', 'media'],
    capabilities: ['Open sites', 'Play YouTube', 'Fill & click'],
    examples: ['Play Yellow by Coldplay on YouTube', 'Open GitHub'],
    colors: ['#CADCFC', '#A0B9D1'],
    meta: ['web', 'media', 'pages'],
  },
  {
    name: 'desktop',
    title: 'Desktop',
    role: 'Controls apps on this PC',
    description:
      'Launches and controls installed apps — Spotify, Notepad, Calculator and more — switches windows, types, presses keys and ' +
      'shortcuts, uses the clipboard, and checks the system.',
    tools: ['desktop', 'media', 'clipboard', 'terminal', 'apps'],
    capabilities: ['Launch apps', 'Type & shortcuts', 'Media keys'],
    examples: ['Open Notepad and type a shopping list', 'Pause the music'],
    colors: ['#F6E7D8', '#E0CFC2'],
    meta: ['apps', 'windows', 'keyboard'],
  },
  {
    name: 'coding',
    title: 'Coding',
    role: 'Reads and writes your code',
    description:
      'Works on your real code: reads files before changing them, runs read-only git commands, opens projects in VS Code, and ' +
      'writes complete, runnable solutions — saved as files when you want them.',
    tools: ['filesystem', 'files', 'apps', 'terminal', 'create_file'],
    capabilities: ['Write & fix code', 'Git status & diffs', 'Save as files'],
    examples: ['Write a Python script that renames photos by date', 'Show me git status for my project'],
    colors: ['#E6DCFB', '#BFB0E6'],
    meta: ['files', 'repos', 'terminal'],
  },
  {
    name: 'memory',
    title: 'Memory',
    role: 'Remembers you',
    description:
      'Keeps durable facts and preferences — how you like things done, what you are working on — so every conversation starts ' +
      'from what Sakhi already knows. Never stores passwords or card numbers.',
    tools: ['memory'],
    capabilities: ['Preferences', 'Facts about you', 'Per-project memory'],
    examples: ['Remember that I prefer short answers', 'What do you know about me?'],
    colors: ['#FCE1EC', '#E6B3C8'],
    meta: ['recall', 'notes', 'you'],
  },
  {
    name: 'automation',
    title: 'Connected Apps',
    role: 'Works inside your connected apps',
    description:
      'Acts in the apps you have connected — GitHub, Notion, shared folders and others — using each app\'s own actions, and reads ' +
      'each result before taking the next step.',
    tools: ['connected app actions'],
    capabilities: ['GitHub', 'Notion', 'Any connected app'],
    examples: ['Create a GitHub issue for the login bug'],
    colors: ['#FFF3C4', '#E6D38A'],
    meta: ['apps', 'workflows'],
  },
];

export const ROSTER_BY_NAME = new Map<string, RosterAgent>(ROSTER.map((a) => [a.name, a]));

/** A stable pair of orb colours for any name (custom agents). */
export function colorsFor(name: string): [string, string] {
  const palette: [string, string][] = [
    ['#CADCFC', '#A0B9D1'], ['#F6E7D8', '#E0CFC2'], ['#D7F5E6', '#A9D9C0'],
    ['#E6DCFB', '#BFB0E6'], ['#FCE1EC', '#E6B3C8'], ['#FFF3C4', '#E6D38A'],
  ];
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}
