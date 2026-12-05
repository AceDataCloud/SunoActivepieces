const assert = require('node:assert/strict');
const test = require('node:test');
const { sunoClient } = require('../dist/src/lib/common/client.js');
const { optimizeStyle } = require('../dist/src/lib/actions/optimize-style.js');
const { createVox } = require('../dist/src/lib/actions/create-vox.js');
const auth = { secret_text: 'offline-only' };
const run = (action, propsValue) => action.run({ auth, propsValue });

test('style optimization sends one prompt and retains the documented text response', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({
    success: true, task_id: 'style-task', trace_id: 'style-trace',
    data: { upsampled_tags: 'Warm folk, soft piano' }, supplier: 'private',
  }));
  const result = await run(optimizeStyle, { prompt: '  warm folk  ' });
  assert.deepEqual(post.mock.calls[0].arguments[0], {
    token: 'offline-only', path: '/suno/style', body: { prompt: 'warm folk' },
  });
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(result, { success: true, task_id: 'style-task', trace_id: 'style-trace',
    data: { upsampled_tags: 'Warm folk, soft piano' } });
});

test('style accepts an unchanged result but rejects missing text or failures without retry', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ success: true, data: { upsampled_tags: 'gentle piano' } }));
  assert.equal((await run(optimizeStyle, { prompt: 'gentle piano' })).data.upsampled_tags, 'gentle piano');
  for (const response of [{ success: true, data: {} }, { success: false, error: { message: 'private' } }]) {
    post.mock.mockImplementation(async () => response);
    await assert.rejects(run(optimizeStyle, { prompt: 'gentle piano' }), /optimized style/);
  }
  await assert.rejects(run(optimizeStyle, { prompt: '  ' }), /style prompt/);
  assert.equal(post.mock.callCount(), 3);
});

test('vocal extraction sends one async request with the exact source and fractional interval', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ task_id: 'vox-task', trace_id: 'trace' }));
  const result = await run(createVox, { audioId: ' clip-1 ', vocalStart: 2.5, vocalEnd: 29.5 });
  assert.deepEqual(post.mock.calls[0].arguments[0], {
    token: 'offline-only', path: '/suno/vox', body: { audio_id: 'clip-1', vocal_start: 2.5, vocal_end: 29.5, async: true },
  });
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(result, { task_id: 'vox-task', status: 'pending', success: false });
});

test('invalid vocal ranges and missing IDs fail before a request', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ task_id: 'vox-task' }));
  for (const props of [
    { audioId: '', vocalStart: 0, vocalEnd: 2 },
    { audioId: 'a', vocalStart: -1, vocalEnd: 2 },
    { audioId: 'a', vocalStart: 2, vocalEnd: 2 },
    { audioId: 'a', vocalStart: 2, vocalEnd: 1 },
    { audioId: 'a', vocalStart: 0, vocalEnd: 30 },
    { audioId: 'a', vocalStart: 0, vocalEnd: Infinity },
    { audioId: 'a', vocalStart: 0, vocalEnd: '10' },
  ]) await assert.rejects(run(createVox, props));
  assert.equal(post.mock.callCount(), 0);
});

test('ambiguous and rejected vocal submissions are not retried', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({}));
  const props = { audioId: 'a', vocalStart: 0, vocalEnd: 1 };
  await assert.rejects(run(createVox, props), /request history/);
  post.mock.mockImplementation(async () => ({ success: false, error: 'failed', task_id: 'do-not-accept' }));
  await assert.rejects(run(createVox, props), /request history/);
  post.mock.mockImplementation(async () => { throw new Error('HTTP 429'); });
  await assert.rejects(run(createVox, props), /429/);
  assert.equal(post.mock.callCount(), 3);
});
