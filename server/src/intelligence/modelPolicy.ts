import type { ProviderId } from '../providers/types.js';
import { providers } from '../providers/manager.js';
import type { PersonaId } from './personas.js';
import { PERSONAS } from './personas.js';
import type { ClassificationResult } from './classifier.js';
import { discoverModelCapabilities, inferModelProfile, markModelUnavailable, type ModelCapabilityProfile } from './capabilityRegistry.js';
import { getUserPreferences, type UserPreferencesLayer } from './sharedMemory.js';

export interface SelectedModelPlan {
  primary: { provider: ProviderId; model: string };
  fallbacks: { provider: ProviderId; model: string }[];
  reason: string;
  autoSwitched: boolean;
  need: 'vision' | 'tools' | 'reasoning' | 'quota' | 'offline';
  profile?: ModelCapabilityProfile;
}

function scoreProfile(
  profile: ModelCapabilityProfile,
  personaId: PersonaId,
  classification: ClassificationResult,
  prefs: UserPreferencesLayer,
  preferCloudOverLocal = false,
): number {
  if (profile.availability !== 'available') return -1000;
  if (prefs.preferLocalOnly && !profile.isLocal) return -1000;

  const caps = PERSONAS[personaId].preferredCapabilities;
  const req = classification.requiredCapabilities;

  if (req.vision && !profile.modalities.includes('vision')) return -500;
  if (req.tools && !profile.supportsTools) return -250;

  let score = 0;

  // Match agent specialization weights
  if (req.coding || (caps.coding ?? 0) >= 8) {
    score += profile.codingStrength * 5;
  }
  if (req.reasoning || (caps.reasoning ?? 0) >= 8) {
    score += profile.reasoningDepth * 4;
  }
  if (req.lowLatency || (caps.speed ?? 0) >= 8) {
    score += profile.speedScore * 4.5;
  }
  if (req.vision && profile.modalities.includes('vision')) {
    score += 35;
  }
  if (req.tools && profile.supportsTools) {
    score += 25;
  }
  if (req.longContext || caps.longContext) {
    score += Math.min(20, Math.floor(profile.contextWindow / 50_000));
  }

  // Respect user's preferred provider as gentle tie-breaker
  if (prefs.preferredCloudProvider && profile.provider === prefs.preferredCloudProvider) {
    score += 8;
  }
  if (profile.isLocal) {
    score += prefs.preferLocalOnly ? 30 : preferCloudOverLocal ? -15 : 2;
  }

  return score;
}

export async function selectOptimalModel(options: {
  personaId: PersonaId;
  classification: ClassificationResult;
  requestedProvider: ProviderId;
  requestedModel: string;
  preferences?: UserPreferencesLayer;
  catalog?: ModelCapabilityProfile[];
}): Promise<SelectedModelPlan> {
  const prefs = options.preferences ?? getUserPreferences();
  const catalog = options.catalog ?? (await discoverModelCapabilities(providers));
  const reqProfile =
    catalog.find((c) => c.provider === options.requestedProvider && c.model === options.requestedModel)
    ?? inferModelProfile(
      options.requestedProvider,
      { id: options.requestedModel, name: options.requestedModel },
      options.requestedProvider === 'ollama' || options.requestedProvider === 'lmstudio',
    );

  // 1. Honor explicit manual override unless unavailable
  if (prefs.manualOverride?.provider && prefs.manualOverride?.model) {
    const manual = catalog.find(
      (c) => c.provider === prefs.manualOverride!.provider && c.model === prefs.manualOverride!.model,
    );
    if (!manual || manual.availability === 'available') {
      const backups = buildFallbackChain(catalog, prefs.manualOverride.provider, prefs.manualOverride.model, options.personaId, options.classification, prefs);
      return {
        primary: { provider: prefs.manualOverride.provider, model: prefs.manualOverride.model },
        fallbacks: backups,
        reason: 'Respecting manual model override preference.',
        autoSwitched:
          prefs.manualOverride.provider !== options.requestedProvider
          || prefs.manualOverride.model !== options.requestedModel,
        need: 'reasoning',
        profile: manual,
      };
    }
  }

  // 2. Honor per-agent user model preference when configured and healthy
  const perAgent = prefs.perAgentModels[options.personaId];
  if (perAgent) {
    const agentMatch = catalog.find((c) => c.provider === perAgent.provider && c.model === perAgent.model);
    if (!agentMatch || agentMatch.availability === 'available') {
      const backups = buildFallbackChain(catalog, perAgent.provider, perAgent.model, options.personaId, options.classification, prefs);
      return {
        primary: { provider: perAgent.provider, model: perAgent.model },
        fallbacks: backups,
        reason: `Using configured model for ${PERSONAS[options.personaId].codename}.`,
        autoSwitched:
          perAgent.provider !== options.requestedProvider
          || perAgent.model !== options.requestedModel,
        need: 'reasoning',
        profile: agentMatch,
      };
    }
  }

  // 3. If auto-switch is disabled by the user, stick to requested model (still supply safe fallbacks if enabled)
  if (!prefs.autoSwitchModels) {
    const fallbacks = prefs.allowFallback
      ? buildFallbackChain(catalog, options.requestedProvider, options.requestedModel, options.personaId, options.classification, prefs)
      : [];
    return {
      primary: { provider: options.requestedProvider, model: options.requestedModel },
      fallbacks,
      reason: 'Automatic model switching is disabled; honoring active selection.',
      autoSwitched: false,
      need: 'reasoning',
      profile: reqProfile,
    };
  }

  // 4. Score all compatible candidates & switch only when gain is meaningful or required capability missing
  const eligible = catalog.filter((c) => !prefs.preferLocalOnly || c.isLocal);
  if (eligible.length === 0) {
    return {
      primary: { provider: options.requestedProvider, model: options.requestedModel },
      fallbacks: [],
      reason: 'No alternate capability catalog entries discovered; keeping active selection.',
      autoSwitched: false,
      need: prefs.preferLocalOnly ? 'offline' : 'reasoning',
      profile: reqProfile,
    };
  }

  const preferCloud = !prefs.preferLocalOnly && !reqProfile.isLocal;
  const ranked = [...eligible]
    .map((profile) => ({
      profile,
      score: scoreProfile(profile, options.personaId, options.classification, prefs, preferCloud),
    }))
    .sort((a, b) => b.score - a.score);

  const best = ranked[0]?.profile ?? reqProfile;
  const reqScore = scoreProfile(reqProfile, options.personaId, options.classification, prefs, preferCloud);
  const reqMissingNeed =
    (options.classification.requiredCapabilities.vision && !reqProfile.modalities.includes('vision'))
    || (options.classification.requiredCapabilities.tools && !reqProfile.supportsTools)
    || reqProfile.availability !== 'available'
    || (prefs.preferLocalOnly && !reqProfile.isLocal);

  const shouldSwitch =
    best.model !== options.requestedModel
    || best.provider !== options.requestedProvider;
  // Respect an explicitly chosen available local model unless the turn requires capabilities it lacks.
  const keepSelectedLocal = reqProfile.isLocal && !reqMissingNeed;
  const worthwhile = reqMissingNeed || (!keepSelectedLocal && (ranked[0].score - reqScore >= 12));

  const chosen = worthwhile && shouldSwitch ? best : reqProfile;
  const switched = chosen.provider !== options.requestedProvider || chosen.model !== options.requestedModel;
  const need: SelectedModelPlan['need'] =
    options.classification.requiredCapabilities.vision && !reqProfile.modalities.includes('vision')
      ? 'vision'
      : options.classification.requiredCapabilities.tools && !reqProfile.supportsTools
        ? 'tools'
        : reqProfile.availability !== 'available'
          ? 'quota'
          : prefs.preferLocalOnly
            ? 'offline'
            : 'reasoning';

  const keepExplicitLocal = chosen.isLocal
    && chosen.provider === options.requestedProvider
    && chosen.model === options.requestedModel;
  const backups = prefs.allowFallback && !keepExplicitLocal
    ? buildFallbackChain(catalog, chosen.provider, chosen.model, options.personaId, options.classification, prefs, switched ? { provider: options.requestedProvider, model: options.requestedModel } : undefined)
    : [];

  return {
    primary: { provider: chosen.provider, model: chosen.model },
    fallbacks: backups,
    reason: switched
      ? `Selected ${chosen.model} (${chosen.provider}) for ${PERSONAS[options.personaId].codename} (${options.classification.category})`
      : `${chosen.model} satisfies ${PERSONAS[options.personaId].codename} requirements.`,
    autoSwitched: switched,
    need,
    profile: chosen,
  };
}

function buildFallbackChain(
  catalog: ModelCapabilityProfile[],
  primaryProvider: ProviderId,
  primaryModel: string,
  personaId: PersonaId,
  classification: ClassificationResult,
  prefs: UserPreferencesLayer,
  requested?: { provider: ProviderId; model: string },
): { provider: ProviderId; model: string }[] {
  const ranked = [...catalog]
    .filter((c) => !(c.provider === primaryProvider && c.model === primaryModel))
    .filter((c) => c.availability === 'available')
    .filter((c) => !prefs.preferLocalOnly || c.isLocal)
    .map((profile) => ({ profile, score: scoreProfile(profile, personaId, classification, prefs) }))
    .filter((x) => x.score > -200)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => ({ provider: x.profile.provider, model: x.profile.model }));
  if (
    requested
    && !(requested.provider === primaryProvider && requested.model === primaryModel)
    && !ranked.some((r) => r.provider === requested.provider && r.model === requested.model)
  ) {
    ranked.push(requested);
  }
  return ranked;
}

export async function runWithModelFallback<T>(
  plan: SelectedModelPlan,
  runner: (target: { provider: ProviderId; model: string }, isFallback: boolean) => Promise<T>,
  onFallback?: (failed: { provider: ProviderId; model: string }, next: { provider: ProviderId; model: string }, err: Error) => void,
): Promise<{ result: T; used: { provider: ProviderId; model: string } }> {
  const candidates = [plan.primary, ...plan.fallbacks];
  let lastError: Error | undefined;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const result = await runner(candidate, i > 0);
      return { result, used: candidate };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      lastError = error;
      if (!/locked to .*automatic model switching|abort|timed out|timeout|empty response/i.test(error.message)) {
        markModelUnavailable(candidate.provider, candidate.model, error.message);
      }
      const next = candidates[i + 1];
      if (!next) break;
      onFallback?.(candidate, next, error);
    }
  }

  throw lastError ?? new Error('All configured models failed to answer.');
}
