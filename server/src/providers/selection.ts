import { AsyncLocalStorage } from 'node:async_hooks';
import type { ProviderId } from './types.js';

type Selection = { provider?: ProviderId; model?: string };
const selections = new AsyncLocalStorage<Selection>();

const DEPRECATED_ALIASES: Record<string, string> = {
  'openrouter:google/gemini-2.0-flash-exp:free': 'openrouter/free',
  'google/gemini-2.0-flash-exp:free': 'openrouter/free',
};

export function resolveSelectionAlias(provider: ProviderId | undefined, model: string | undefined): string | undefined {
  if (!model) return model;
  return DEPRECATED_ALIASES[`${provider ?? ''}:${model}`] ?? (provider === 'openrouter' ? DEPRECATED_ALIASES[model] : undefined) ?? model;
}

export const currentSelection = () => selections.getStore();
export function withSelection<T>(selection: Selection, work: () => T): T {
  const normalized = selection.model
    ? { ...selection, model: resolveSelectionAlias(selection.provider, selection.model) }
    : { ...selection };
  return selections.run(normalized, work);
}
export function assertSelection(provider: ProviderId, model: string): void {
  const selected = currentSelection();
  const normModel = resolveSelectionAlias(provider, model);
  if (selected && (selected.provider && selected.provider !== provider || selected.model && selected.model !== normModel)) {
    throw new Error(`This task is locked to ${selected.provider || 'the selected provider'} / ${selected.model || 'the selected model'}. Automatic model switching is disabled.`);
  }
}
export function pinSelection(provider: ProviderId, model: string): void {
  assertSelection(provider, model);
  const selected = currentSelection();
  if (selected) { selected.provider = provider; selected.model = model; }
}
