// Seedance video models only (no Seedream / 1.0). Checked against Ark docs 2026-11.
export const MODELS = [
  { id: 'doubao-seedance-2-5-flash-261115', name: 'Seedance 2.5 Flash', tag: 'FAST', description: '快速文生视频', resolutions: ['480p', '720p'], minDuration: 4, maxDuration: 30, autoDuration: true, audio: true },
  { id: 'doubao-seedance-2-5-260628', name: 'Seedance 2.5', tag: '4K', description: '精细画质与更长镜头', resolutions: ['480p', '720p', '1080p', '4k'], minDuration: 4, maxDuration: 30, autoDuration: true, audio: true },
  { id: 'doubao-seedance-2-0-260128', name: 'Seedance 2.0', tag: '4K', description: '多模态文生视频', resolutions: ['480p', '720p', '1080p', '4k'], minDuration: 4, maxDuration: 15, autoDuration: true, audio: true },
  { id: 'doubao-seedance-2-0-fast-260128', name: 'Seedance 2.0 Fast', tag: 'FAST', description: '更快的 2.0 文生视频', resolutions: ['480p', '720p'], minDuration: 4, maxDuration: 15, autoDuration: true, audio: true },
  { id: 'doubao-seedance-2-0-mini-260615', name: 'Seedance 2.0 Mini', tag: 'MINI', description: '轻量文生视频', resolutions: ['480p', '720p'], minDuration: 4, maxDuration: 15, autoDuration: true, audio: true },
];

export const DEFAULT_MODEL = MODELS[0].id;
export function getModel(id) {
  return MODELS.find(model => model.id === id);
}
