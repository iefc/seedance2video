import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, DEFAULT_MODEL, getModel, durationOptions, isAllowedDuration } from '../public/models.js';
import { validateGeneration } from '../server/validate.mjs';

const sampleAsset = {
  id: 'asset-1',
  filename: 'a.jpg',
  name: 'ref.jpg',
  mime: 'image/jpeg',
  size: 1200,
  width: 800,
  height: 600,
  url: '/media/uploads/a.jpg',
};

test('models: Seedance 2.x/2.5 only, default is 2.5 with 1080p', () => {
  assert.ok(MODELS.length >= 5);
  assert.ok(MODELS.every(m => !m.id.includes('1-0')));
  assert.equal(DEFAULT_MODEL, 'doubao-seedance-2-5-260628');
  assert.equal(getModel(DEFAULT_MODEL)?.name, 'Seedance 2.5');
  assert.ok(getModel(DEFAULT_MODEL).resolutions.includes('1080p'));
});

test('durationOptions: continuous to 30, then 5s steps to max', () => {
  const full = getModel('doubao-seedance-2-5-260628');
  const options = durationOptions(full);
  assert.ok(options.includes(4));
  assert.ok(options.includes(30));
  assert.ok(options.includes(35));
  assert.ok(options.includes(60));
  assert.ok(options.includes(-1));
  assert.ok(!options.includes(31));
  assert.ok(!options.includes(33));
  assert.ok(isAllowedDuration(45, full));
  assert.ok(!isAllowedDuration(31, full));
});

test('validateGeneration rejects empty or overlong prompt without assets', () => {
  const flash = getModel('doubao-seedance-2-5-flash-261115');
  assert.throws(() => validateGeneration({ prompt: '' }, [], flash), /提示词/);
  assert.throws(() => validateGeneration({ prompt: '   ' }, [], flash), /提示词/);
  assert.throws(() => validateGeneration({ prompt: 'x'.repeat(10001) }, [], flash), /10,000|10000/);
});

test('Flash: 480p/720p only; duration stepped to 60', () => {
  const flash = getModel('doubao-seedance-2-5-flash-261115');
  const ok = validateGeneration({ prompt: '雾中山谷', parameters: { duration: 30, resolution: '720p' } }, [], flash);
  assert.equal(ok.parameters.duration, 30);
  assert.equal(ok.parameters.resolution, '720p');
  assert.equal(validateGeneration({ prompt: '自动', parameters: { duration: -1 } }, [], flash).parameters.duration, -1);
  assert.equal(validateGeneration({ prompt: '长镜', parameters: { duration: 45 } }, [], flash).parameters.duration, 45);
  assert.throws(() => validateGeneration({ prompt: '高', parameters: { resolution: '1080p' } }, [], flash), /仅支持|分辨率/);
  assert.throws(() => validateGeneration({ prompt: '长', parameters: { duration: 31 } }, [], flash), /时长/);
  assert.throws(() => validateGeneration({ prompt: '短', parameters: { duration: 3 } }, [], flash), /时长/);
});

test('Seedance 2.5 accepts 1080p and 60s', () => {
  const full = getModel('doubao-seedance-2-5-260628');
  const result = validateGeneration(
    { prompt: '城市夜景', parameters: { resolution: '1080p', duration: 60 } },
    [],
    full,
  );
  assert.equal(result.parameters.resolution, '1080p');
  assert.equal(result.parameters.duration, 60);
});

test('reference images: mode switches and empty prompt allowed with assets', () => {
  const full = getModel('doubao-seedance-2-5-260628');
  const result = validateGeneration(
    { prompt: '', assetIds: [sampleAsset.id], parameters: { mode: 'reference', resolution: '1080p' } },
    [sampleAsset],
    full,
  );
  assert.equal(result.parameters.mode, 'reference');
  assert.equal(result.assets.length, 1);
  assert.throws(
    () => validateGeneration({ prompt: 'x', assetIds: ['missing'], parameters: { mode: 'reference' } }, [sampleAsset], full),
    /不存在/,
  );
  assert.throws(
    () => validateGeneration({ prompt: 'x', parameters: { mode: 'text' }, assetIds: [sampleAsset.id] }, [sampleAsset], full),
    /纯文生视频|参考图/,
  );
});

test('validateGeneration rejects invalid ratio and non-boolean flags', () => {
  const flash = getModel('doubao-seedance-2-5-flash-261115');
  assert.throws(() => validateGeneration({ prompt: 'x', parameters: { ratio: '2:1' } }, [], flash), /比例/);
  assert.throws(() => validateGeneration({ prompt: 'x', parameters: { generate_audio: 'yes' } }, [], flash), /generate_audio|布尔/);
  assert.throws(() => validateGeneration({ prompt: 'x', parameters: { watermark: 1 } }, [], flash), /watermark|布尔/);
});

test('validateGeneration returns trimmed prompt and defaults', () => {
  const full = getModel('doubao-seedance-2-5-260628');
  const result = validateGeneration({ prompt: '  清晨山谷  ' }, [], full);
  assert.equal(result.prompt, '清晨山谷');
  assert.equal(result.parameters.ratio, '16:9');
  assert.equal(result.parameters.resolution, '720p');
  assert.equal(result.parameters.duration, 5);
  assert.equal(result.parameters.generate_audio, true);
  assert.equal(result.parameters.watermark, false);
  assert.equal(result.parameters.mode, 'text');
});
