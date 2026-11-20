import { DEFAULT_MODEL, MODELS } from '../../public/models.js';
import type { Draft, Model, Parameters } from '@/types';

export const defaults: Parameters = {
  ratio: '16:9',
  resolution: '720p',
  duration: 5,
  generate_audio: true,
  watermark: false,
};

export const storage = {
  get<T>(key: string, fallback: T): T {
    try {
      return JSON.parse(localStorage.getItem(`seedance2:${key}`) || 'null') ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(`seedance2:${key}`, JSON.stringify(value));
    } catch {
      /* ignore quota */
    }
  },
};

export function normalizeDraft(draft: Draft, models: Model[] = MODELS as Model[]): Draft {
  const spec = models.find(m => m.id === draft.model) || models[0];
  const p = { ...defaults, ...draft.parameters };
  if (!spec.resolutions.includes(p.resolution)) p.resolution = '720p';
  if (!((p.duration === -1 && spec.autoDuration) || (p.duration >= spec.minDuration && p.duration <= spec.maxDuration))) {
    p.duration = 5;
  }
  if (!spec.autoDuration && p.ratio === 'adaptive') p.ratio = '16:9';
  if (!spec.audio) p.generate_audio = false;
  return { prompt: draft.prompt || '', model: spec.id, parameters: p };
}

export function readDraft(model = storage.get('selected-model', DEFAULT_MODEL)): Draft {
  const saved = storage.get<Partial<Draft>>('draft', {});
  return normalizeDraft({
    prompt: saved.prompt || '',
    model: saved.model || model,
    parameters: { ...defaults, ...saved.parameters },
  });
}
