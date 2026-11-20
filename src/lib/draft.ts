import { DEFAULT_MODEL, MODELS, durationOptions, isAllowedDuration } from '../../public/models.js';
import type { Asset, Draft, Model, Parameters } from '@/types';

export const defaults: Parameters = {
  mode: 'text',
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

export function assetFitsModel(asset: Pick<Asset, 'width' | 'height'>, _model: Model) {
  const w = asset.width;
  const h = asset.height;
  if (!w || !h) return true;
  return Math.min(w, h) >= 300 && Math.max(w, h) <= 6000 && w / h >= 0.4 && w / h <= 2.5;
}

export function normalizeDraft(draft: Draft, models: Model[] = MODELS as Model[]): Draft {
  const spec = models.find(m => m.id === draft.model) || models[0];
  const assets = draft.assets || [];
  const p = { ...defaults, ...draft.parameters };
  if (assets.length && p.mode === 'text') p.mode = 'reference';
  if (!assets.length && p.mode !== 'text') p.mode = 'text';
  if (!spec.resolutions.includes(p.resolution)) p.resolution = spec.resolutions.includes('1080p') ? '1080p' : '720p';
  if (!isAllowedDuration(p.duration, spec)) p.duration = 5;
  if (p.mode === 'frames' && spec.forceAdaptiveFrames) p.ratio = 'adaptive';
  if (!spec.autoDuration && p.mode === 'text' && p.ratio === 'adaptive') p.ratio = '16:9';
  if (!spec.audio) p.generate_audio = false;
  return { prompt: draft.prompt || '', model: spec.id, assets, parameters: p };
}

export function readDraft(model = storage.get('selected-model', DEFAULT_MODEL)): Draft {
  const saved = storage.get<Partial<Draft>>('draft', {});
  return normalizeDraft({
    prompt: saved.prompt || '',
    model: saved.model || model,
    assets: saved.assets || [],
    parameters: { ...defaults, ...saved.parameters },
  });
}

export async function validateImageFile(file: File, model: Model) {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) throw new Error('请选择 JPG、PNG、WEBP 或 GIF 图片。');
  if (file.size >= 30 * 1024 * 1024) throw new Error(`${file.name} 超过单张 30MB 的限制。`);
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!assetFitsModel({ width: image.naturalWidth, height: image.naturalHeight }, model)) {
      throw new Error(`${file.name} 的尺寸需为 300–6000px，宽高比 0.4–2.5。`);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

export { durationOptions };
