import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, DEFAULT_MODEL, getModel } from '../public/models.js';
import { validateGeneration } from '../server/validate.mjs';

test('models: Seedance 2.x/2.5 only, no 1.0, default is Flash', () => {
  assert.ok(MODELS.length >= 5);
  assert.ok(MODELS.every(m => !m.id.includes('1-0')));
  assert.equal(DEFAULT_MODEL, 'doubao-seedance-2-5-flash-261115');
  assert.equal(getModel(DEFAULT_MODEL)?.name, 'Seedance 2.5 Flash');
});

test('validateGeneration rejects empty or overlong prompt', () => {
  const flash = getModel(DEFAULT_MODEL);
  assert.throws(() => validateGeneration({ prompt: '' }, flash), /提示词/);
  assert.throws(() => validateGeneration({ prompt: '   ' }, flash), /提示词/);
  assert.throws(() => validateGeneration({ prompt: 'x'.repeat(10001) }, flash), /10,000|10000/);
});

test('Flash: duration 4–30 or -1; resolution 480p/720p only', () => {
  const flash = getModel(DEFAULT_MODEL);
  const ok = validateGeneration({ prompt: '雾中山谷', parameters: { duration: 30, resolution: '720p' } }, flash);
  assert.equal(ok.parameters.duration, 30);
  assert.equal(ok.parameters.resolution, '720p');
  assert.equal(validateGeneration({ prompt: '自动', parameters: { duration: -1 } }, flash).parameters.duration, -1);
  assert.throws(() => validateGeneration({ prompt: '高', parameters: { resolution: '1080p' } }, flash), /仅支持|分辨率/);
  assert.throws(() => validateGeneration({ prompt: '长', parameters: { duration: 31 } }, flash), /时长/);
  assert.throws(() => validateGeneration({ prompt: '短', parameters: { duration: 3 } }, flash), /时长/);
});

test('validateGeneration rejects invalid ratio and non-boolean flags', () => {
  const flash = getModel(DEFAULT_MODEL);
  assert.throws(() => validateGeneration({ prompt: 'x', parameters: { ratio: '2:1' } }, flash), /比例/);
  assert.throws(() => validateGeneration({ prompt: 'x', parameters: { generate_audio: 'yes' } }, flash), /generate_audio|布尔/);
  assert.throws(() => validateGeneration({ prompt: 'x', parameters: { watermark: 1 } }, flash), /watermark|布尔/);
});

test('validateGeneration returns trimmed prompt and defaults', () => {
  const full = getModel('doubao-seedance-2-5-260628');
  const result = validateGeneration({ prompt: '  清晨山谷  ' }, full);
  assert.equal(result.prompt, '清晨山谷');
  assert.equal(result.parameters.ratio, '16:9');
  assert.equal(result.parameters.resolution, '720p');
  assert.equal(result.parameters.duration, 5);
  assert.equal(result.parameters.generate_audio, true);
  assert.equal(result.parameters.watermark, false);
});
