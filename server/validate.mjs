import { MODELS, durationOptions, isAllowedDuration } from '../public/models.js';

class AppError extends Error {
  constructor(status, message, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function assert(condition, message, status = 400) {
  if (!condition) throw new AppError(status, message);
}

export { AppError, assert, durationOptions };

const MB = 1024 * 1024;

function validateAssetDimensions(assets) {
  for (const { width: w, height: h } of assets) {
    if (!w || !h) continue;
    assert(
      Math.min(w, h) >= 300 && Math.max(w, h) <= 6000 && w / h >= 0.4 && w / h <= 2.5,
      '参考图片宽高需为 300–6000px、宽高比为 0.4–2.5。',
    );
  }
}

export function validateGeneration(input, uploads = [], spec = MODELS[0]) {
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  assert(prompt.length <= 10000, '提示词过长，请控制在 10,000 字以内。');
  const ids = input.assetIds ?? [];
  assert(Array.isArray(ids) && ids.length <= spec.maxReferences && ids.every(id => typeof id === 'string'), `${spec.name} 最多支持 ${spec.maxReferences} 张参考图片。`);
  const assets = ids.map(id => uploads.find(item => item.id === id));
  assert(assets.every(Boolean), '部分参考图片不存在，请重新上传。');
  validateAssetDimensions(assets);
  assert(prompt || assets.length, '请输入提示词或添加参考图片。');

  const p = input.parameters ?? {};
  assert(p && typeof p === 'object' && !Array.isArray(p), '生成参数格式不正确。');
  const mode = p.mode ?? (assets.length ? 'reference' : 'text');
  assert(['text', 'reference', 'frames'].includes(mode), '请选择有效的生成模式。');
  if (mode === 'frames') {
    assert(assets.length >= 1 && assets.length <= spec.frameImages, `首尾帧模式需要 1–${spec.frameImages} 张图片。`);
  } else if (mode === 'reference') {
    assert(assets.length <= spec.maxReferences, `${spec.name} 最多支持 ${spec.maxReferences} 张参考图。`);
  } else {
    assert(assets.length === 0, '纯文生视频请先移除参考图，或改为参考图模式。');
  }

  const ratio = mode === 'frames' && spec.forceAdaptiveFrames ? 'adaptive' : (p.ratio ?? '16:9');
  assert(['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'].includes(ratio), '不支持的画面比例。');
  assert(spec.autoDuration || assets.length || ratio !== 'adaptive', '文生视频不支持自动比例，请选择具体比例。');

  const resolution = p.resolution ?? '720p';
  assert(spec.resolutions.includes(resolution), `${spec.name} 仅支持 ${spec.resolutions.join('、')} 分辨率。`);

  const duration = p.duration ?? 5;
  assert(isAllowedDuration(duration, spec), `${spec.name} 时长可选 ${durationOptions(spec).filter(v => v !== -1).join('、')} 秒${spec.autoDuration ? '，或自动' : ''}。`);

  for (const key of ['generate_audio', 'watermark']) {
    assert(p[key] === undefined || typeof p[key] === 'boolean', `${key} 必须是布尔值。`);
  }

  assert(
    assets.reduce((n, a) => n + Math.ceil(a.size / 3) * 4, 0) + Buffer.byteLength(prompt) + 10000 < 64 * MB,
    '参考图片合计过大，Base64 请求不能超过 64MB，请减少图片或压缩后上传。',
  );

  return {
    prompt,
    assets,
    parameters: {
      mode: assets.length ? (mode === 'frames' ? 'frames' : 'reference') : 'text',
      ratio,
      resolution,
      duration,
      generate_audio: spec.audio ? (p.generate_audio ?? true) : false,
      watermark: p.watermark ?? false,
    },
  };
}
