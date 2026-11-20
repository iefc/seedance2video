// Seedance video models. Caps follow Ark docs (2026-11); durationSteps above 30 are product options that may be rejected by the API.
export const MODELS = [
  {
    id: 'doubao-seedance-2-5-260628',
    name: 'Seedance 2.5',
    tag: '4K',
    description: '支持 1080p/4K，多图参考与更长镜头',
    resolutions: ['480p', '720p', '1080p', '4k'],
    minDuration: 4,
    maxDuration: 60,
    autoDuration: true,
    audio: true,
    maxReferences: 30,
    frameImages: 2,
    forceAdaptiveFrames: true,
    omniType: true,
  },
  {
    id: 'doubao-seedance-2-5-flash-261115',
    name: 'Seedance 2.5 Flash',
    tag: 'FAST',
    description: '更快更省；分辨率最高 720p',
    resolutions: ['480p', '720p'],
    minDuration: 4,
    maxDuration: 60,
    autoDuration: true,
    audio: true,
    maxReferences: 10,
    frameImages: 2,
    forceAdaptiveFrames: true,
    omniType: true,
  },
  {
    id: 'doubao-seedance-2-0-260128',
    name: 'Seedance 2.0',
    tag: '4K',
    description: '支持 1080p/4K 的多模态视频',
    resolutions: ['480p', '720p', '1080p', '4k'],
    minDuration: 4,
    maxDuration: 15,
    autoDuration: true,
    audio: true,
    maxReferences: 9,
    frameImages: 2,
    forceAdaptiveFrames: false,
    omniType: false,
  },
  {
    id: 'doubao-seedance-2-0-fast-260128',
    name: 'Seedance 2.0 Fast',
    tag: 'FAST',
    description: '更快的 2.0；分辨率最高 720p',
    resolutions: ['480p', '720p'],
    minDuration: 4,
    maxDuration: 15,
    autoDuration: true,
    audio: true,
    maxReferences: 9,
    frameImages: 2,
    forceAdaptiveFrames: false,
    omniType: false,
  },
  {
    id: 'doubao-seedance-2-0-mini-260615',
    name: 'Seedance 2.0 Mini',
    tag: 'MINI',
    description: '轻量 2.0；分辨率最高 720p',
    resolutions: ['480p', '720p'],
    minDuration: 4,
    maxDuration: 15,
    autoDuration: true,
    audio: true,
    maxReferences: 9,
    frameImages: 2,
    forceAdaptiveFrames: false,
    omniType: false,
  },
];

export const DEFAULT_MODEL = MODELS[0].id;
export function getModel(id) {
  return MODELS.find(model => model.id === id);
}

/** 4…min(30,max) 连续秒；超过 30 仅 35/40/45/50/55/60（且不超过 maxDuration） */
export function durationOptions(spec) {
  const options = [];
  const continuousMax = Math.min(30, spec.maxDuration);
  for (let value = spec.minDuration; value <= continuousMax; value += 1) options.push(value);
  if (spec.maxDuration > 30) {
    for (const value of [35, 40, 45, 50, 55, 60]) {
      if (value >= spec.minDuration && value <= spec.maxDuration) options.push(value);
    }
  }
  if (spec.autoDuration) options.push(-1);
  return options;
}

export function isAllowedDuration(duration, spec) {
  return durationOptions(spec).includes(duration);
}
