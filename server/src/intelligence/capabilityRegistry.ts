import type { ModelInfo, ProviderId } from '../providers/types.js';
import { providers } from '../providers/manager.js';

export type LatencyTier = 'instant' | 'fast' | 'balanced' | 'deep';
export type AvailabilityStatus = 'available' | 'degraded' | 'unavailable';

export interface ModelCapabilityProfile {
  provider: ProviderId;
  model: string;
  label: string;
  modalities: ('text' | 'vision')[];
  supportsTools: boolean;
  supportsThinking: boolean;
  reasoningDepth: number; // 1..10
  codingStrength: number; // 1..10
  latencyTier: LatencyTier;
  speedScore: number; // 1..10
  contextWindow: number;
  isLocal: boolean;
  privacyCompatible: 'local-private' | 'cloud-standard';
  availability: AvailabilityStatus;
  lastError?: string;
}

const degradedModels = new Map<string, { until: number; reason: string }>();
const DEGRADED_COOLDOWN_MS = 3 * 60_000;

function keyOf(provider: ProviderId, model: string): string {
  return `${provider}:${model}`;
}

export function markModelUnavailable(provider: ProviderId, model: string, reason: string): void {
  degradedModels.set(keyOf(provider, model), {
    until: Date.now() + DEGRADED_COOLDOWN_MS,
    reason,
  });
}

export function clearModelUnavailable(provider: ProviderId, model: string): void {
  degradedModels.delete(keyOf(provider, model));
}

export function resetCapabilityHealth(): void {
  degradedModels.clear();
}

export function inferModelProfile(provider: ProviderId, info: ModelInfo, isLocal: boolean): ModelCapabilityProfile {
  const id = info.id.toLowerCase();
  const k = keyOf(provider, info.id);
  const blocked = degradedModels.get(k);
  const stillBlocked = Boolean(blocked && blocked.until > Date.now());
  if (blocked && !stillBlocked) degradedModels.delete(k);

  // Coding strength heuristics across cloud + local model families
  let coding = 5;
  let reasoning = 6;
  let speed = 6;
  let latencyTier: LatencyTier = 'balanced';

  if (/\b(opus|sonnet|claude-3\.7|claude-4|o1|o3|o4|gpt-4\.1|gpt-4o|gpt-5|gemini-2\.5-pro|gemini-3|deepseek-r1|deepseek-coder|qwen2\.5-coder|codellama|codestral)\b/.test(id)) {
    coding = 9;
    reasoning = 9;
  } else if (/(?:^|[:/.-])(?:flash-lite|nano|mini|haiku|instant|e2b|e4b|0\.5b|1b|1\.5b|2b|3b|4b|7b|8b)(?:$|[:/.-])|\bgemma[234]?(?::(?:e2b|e4b|latest|[1-9]b)|\b)|\bphi-?[34](?:-mini)?\b|\bllama-?3\.[12](?::(?:1b|3b|8b|latest))?\b/.test(id)) {
    coding = 5;
    reasoning = 5;
    speed = 10;
    latencyTier = 'instant';
  } else if (/\b(flash|4o-mini|3\.5|32b|14b|mixtral|groq)\b/.test(id)) {
    coding = 7;
    reasoning = 7;
    speed = 9;
    latencyTier = 'fast';
  }

  if (/\b(opus|o1|o3|r1|2\.5-pro|pro)\b/.test(id)) {
    reasoning = 10;
    speed = 4;
    latencyTier = 'deep';
  }
  if (provider === 'groq') {
    speed = Math.min(10, speed + 2);
    if (latencyTier === 'balanced') latencyTier = 'fast';
  }

  const vision = Boolean(
    info.supportsVision
    || /\b(vision|4o|gemini|claude-3|claude-4|llava|vl|pixtral|gpt-4\.1|gpt-5)\b|gemma[34]/i.test(id),
  );
  const supportsTools = info.supportsTools !== false;
  const supportsThinking = Boolean(info.supportsThinking || /\b(r1|o1|o3|o4|thinking|2\.5-pro|sonnet)\b/.test(id));
  const contextWindow = info.contextWindow ?? (provider === 'gemini' ? 1_000_000 : isLocal ? 32_768 : 128_000);

  return {
    provider,
    model: info.id,
    label: info.name || info.id,
    modalities: vision ? ['text', 'vision'] : ['text'],
    supportsTools,
    supportsThinking,
    reasoningDepth: reasoning,
    codingStrength: coding,
    latencyTier,
    speedScore: speed,
    contextWindow,
    isLocal,
    privacyCompatible: isLocal ? 'local-private' : 'cloud-standard',
    availability: stillBlocked ? 'degraded' : 'available',
    lastError: stillBlocked ? blocked?.reason : undefined,
  };
}

/**
 * Queries currently available providers and returns enriched capability profiles
 * across local runtimes and configured cloud providers.
 */
export async function discoverModelCapabilities(
  providerList: Pick<typeof providers, 'available' | 'listModels'> = providers,
): Promise<ModelCapabilityProfile[]> {
  const avail = await providerList.available().catch(() => []);
  const ready = avail.filter((p) => p.ready);
  const lists = await Promise.all(
    ready.map(async (p) => {
      const models = await providerList.listModels(p.id).catch(() => []);
      return models.map((m) => inferModelProfile(p.id, m, p.isLocal));
    }),
  );
  return lists.flat();
}
