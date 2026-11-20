import { MODELS } from '../public/models.js';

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

export { AppError, assert };

export function validateGeneration(input, spec = MODELS[0]) {
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  assert(prompt.length > 0 && prompt.length <= 10000, '提示词需为 1–10,000 个字符。');
  const p = input.parameters ?? {};
  assert(p && typeof p === 'object' && !Array.isArray(p), '生成参数格式不正确。');
  const ratio = p.ratio ?? '16:9';
  assert(['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'].includes(ratio), '不支持的画面比例。');
  assert(spec.autoDuration || ratio !== 'adaptive', '当前模型文生视频不支持自动比例，请选择具体比例。');
  const resolution = p.resolution ?? '720p';
  assert(spec.resolutions.includes(resolution), `${spec.name} 仅支持 ${spec.resolutions.join('、')} 分辨率。`);
  const duration = p.duration ?? 5;
  assert(
    Number.isInteger(duration) && ((spec.autoDuration && duration === -1) || (duration >= spec.minDuration && duration <= spec.maxDuration)),
    `${spec.name} 视频时长应为 ${spec.minDuration}–${spec.maxDuration} 秒${spec.autoDuration ? '，或选择自动' : ''}。`,
  );
  for (const key of ['generate_audio', 'watermark']) {
    assert(p[key] === undefined || typeof p[key] === 'boolean', `${key} 必须是布尔值。`);
  }
  return {
    prompt,
    parameters: {
      ratio,
      resolution,
      duration,
      generate_audio: spec.audio ? (p.generate_audio ?? true) : false,
      watermark: p.watermark ?? false,
    },
  };
}
