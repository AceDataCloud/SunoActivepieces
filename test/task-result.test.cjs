const assert = require('node:assert/strict');
const test = require('node:test');

const { sunoClient } = require('../dist/src/lib/common/client.js');

test('a streaming preview stays pending', () => {
  const result = sunoClient.normalizeTask({
    taskId: 'one-task',
    body: {
      finished_at: null,
      response: { state: 'pending', data: [{ audio_url: 'https://example.com/preview.mp3' }] },
    },
  });
  assert.equal(result.status, 'pending');
  assert.equal(result.success, false);
  assert.deepEqual(result.media_urls, []);
  assert.doesNotMatch(JSON.stringify(result.result), /preview\.mp3/);
});

test('a finished task exposes its audio and hides internal routing', () => {
  const result = sunoClient.normalizeTask({
    taskId: 'same-task',
    body: {
      finished_at: '2026-10-11T00:00:00Z',
      response: JSON.stringify({
        state: 'complete',
        data: [{ audio_url: 'https://example.com/final.mp3', supplier: 'internal' }],
      }),
    },
  });
  assert.equal(result.status, 'succeeded');
  assert.equal(result.success, true);
  assert.deepEqual(result.media_urls, ['https://example.com/final.mp3']);
  assert.equal(JSON.stringify(result).includes('internal'), false);
});

test('failed tasks cannot appear as successful media', () => {
  const result = sunoClient.normalizeTask({
    taskId: 'failed-task',
    body: { id: 'failed-task', finished_at: 1700000000, response: { state: 'failed', error: { message: 'private detail' }, audio_url: 'https://example.com/preview.mp3' } },
  });
  assert.equal(result.status, 'failed');
  assert.equal(result.success, false);
  assert.deepEqual(result.media_urls, []);
  assert.equal(JSON.stringify(result).includes('private detail'), false);
  assert.doesNotMatch(JSON.stringify(result.result), /preview\.mp3/);
});

test('unknown or mismatched task responses do not silently become the requested task', () => {
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'original', body: {} }), /not found/);
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'original', body: { id: 'other', finished_at: null } }), /original task/);
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'original', body: { id: 'original', finished_at: 1,
    response: { task_id: 'other', data: [{ state: 'succeeded', audio_url: 'https://example.test/a.mp3' }] } } }), /original task/);
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'original', body: { id: 'original', trace_id: 'one', finished_at: 1,
    response: { trace_id: 'two', data: [{ audio_url: 'https://example.test/a.mp3' }] } } }), /original task trace/);
});

test('a task without finished_at is pending even if a preview claims success', () => {
  const result = sunoClient.normalizeTask({ taskId: 'original', body: { id: 'original', response: {
    task_id: 'original', data: [{ id: 'clip', state: 'succeeded', audio_url: 'https://example.test/preview.mp3' }],
  } } });
  assert.equal(result.status, 'pending');
  assert.deepEqual(result.media_urls, []);
  assert.doesNotMatch(JSON.stringify(result.result), /preview\.mp3/);
});

test('a finished task without audio is not reported as a successful song', () => {
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'original', body: { id: 'original', finished_at: 1,
    response: { success: true, task_id: 'original', data: [] } } }), /no final audio/);
});

test('a pending clip prevents completion even if another clip finished', () => {
  const result = sunoClient.normalizeTask({ taskId: 'original', body: { id: 'original', finished_at: 1,
    response: { task_id: 'original', data: [
      { state: 'succeeded', audio_url: 'https://example.test/one.mp3' },
      { state: 'running', audio_url: 'https://example.test/two.mp3' },
    ] } } });
  assert.equal(result.status, 'pending');
  assert.deepEqual(result.media_urls, []);
  assert.doesNotMatch(JSON.stringify(result.result), /example\.test/);
});
