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

test('a completed vocal extraction without a media URL returns its VOX ID', () => {
  const result = sunoClient.normalizeTask({ taskId: 'vox-task', body: {
    id: 'vox-task', api_id: 'a8d46e2d-a042-4321-ab97-a5ab1d7fed5e', finished_at: 1700000000,
    response: { success: true, task_id: 'vox-task', data: {
      id: 'vox-id', source_clip_id: 'source', status: 'complete', vocal_start_s: '2.0', vocal_end_s: '10.0',
    } },
  } });
  assert.equal(result.status, 'succeeded');
  assert.equal(result.success, true);
  assert.deepEqual(result.media_urls, []);
  assert.equal(result.result.data.id, 'vox-id');
});

test('the no-URL VOX shape is recognized even if the task API omits api_id', () => {
  const result = sunoClient.normalizeTask({ taskId: 'vox-task', body: {
    id: 'vox-task', finished_at: 1700000000, response: { success: true, task_id: 'vox-task', data: {
      id: 'vox-id', source_clip_id: 'source', status: 'complete', vocal_start_s: '2.0', vocal_end_s: '10.0',
    } },
  } });
  assert.equal(result.status, 'succeeded');
  assert.equal(result.result.data.id, 'vox-id');
  assert.deepEqual(result.media_urls, []);
});

test('VOX responses with a vocal URL retain it and support the documented shape without api_id', () => {
  const result = sunoClient.normalizeTask({ taskId: 'vox-task', body: {
    id: 'vox-task', finished_at: 1700000000, response: { success: true, task_id: 'vox-task', data: {
      id: 'vox-id', source_clip_id: 'source', status: 'complete', vocal_audio_url: 'https://example.test/vox.mp3',
    } },
  } });
  assert.equal(result.status, 'succeeded');
  assert.deepEqual(result.media_urls, ['https://example.test/vox.mp3']);
  assert.equal(result.result.data.id, 'vox-id');
});

test('a pending VOX preview is not a completed extraction and hides its media URL', () => {
  const result = sunoClient.normalizeTask({ taskId: 'vox-task', body: {
    id: 'vox-task', api_id: 'a8d46e2d-a042-4321-ab97-a5ab1d7fed5e', finished_at: null,
    response: { success: true, task_id: 'vox-task', data: { id: 'vox-id', status: 'complete', vocal_audio_url: 'https://example.test/preview.mp3' } },
  } });
  assert.equal(result.status, 'pending');
  assert.deepEqual(result.media_urls, []);
  assert.doesNotMatch(JSON.stringify(result.result), /preview\.mp3/);
});

test('finished VOX without its ID and non-VOX ID-only data do not report success', () => {
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'vox-task', body: {
    id: 'vox-task', api_id: 'a8d46e2d-a042-4321-ab97-a5ab1d7fed5e', finished_at: 1,
    response: { success: true, task_id: 'vox-task', data: { status: 'complete', vocal_audio_url: 'https://example.test/vox.mp3' } },
  } }), /no vocal ID/);
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'song-task', body: {
    id: 'song-task', finished_at: 1, response: { success: true, task_id: 'song-task', data: { id: 'clip', status: 'complete' } },
  } }), /no final audio/);
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'song-task', body: {
    id: 'song-task', api_id: '09a26295-5972-4392-9318-dcd9b218f90d', finished_at: 1,
    response: { success: true, task_id: 'song-task', data: { id: 'clip', status: 'complete', vocal_audio_url: 'https://example.test/vox.mp3' } },
  } }), /no final audio/);
});
