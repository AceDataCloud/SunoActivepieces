const assert = require('node:assert/strict');
const test = require('node:test');
const { sunoClient } = require('../dist/src/lib/common/client.js');
const { getTasks } = require('../dist/src/lib/actions/get-tasks.js');
const { generateLyrics } = require('../dist/src/lib/actions/generate-lyrics.js');
const { uploadAudio } = require('../dist/src/lib/actions/upload-audio.js');
const { coverAudio } = require('../dist/src/lib/actions/cover-audio.js');
const { separateStems } = require('../dist/src/lib/actions/separate-stems.js');
const auth = { secret_text: 'offline-only' };
const run = (action, propsValue) => action.run({ auth, propsValue });

const audioTask = (id) => ({ id, finished_at: 1700000000, response: {
  success: true, task_id: id, data: [{ id: `${id}-clip`, state: 'succeeded', audio_url: 'https://example.test/audio.mp3' }],
} });

test('batch lookup sends one request and returns all tasks in requested order', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ items: [audioTask('b'), audioTask('a')], count: 2 }));
  const output = await run(getTasks, { taskIds: 'a, b' });
  assert.deepEqual(post.mock.calls[0].arguments[0], { token: 'offline-only', path: '/suno/tasks',
    body: { action: 'retrieve_batch', ids: ['a', 'b'] } });
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(output.items.map((item) => item.task_id), ['a', 'b']);
  assert(output.items.every((item) => item.status === 'succeeded'));
  assert.equal(output.count, 2);
});

test('batch lookup rejects duplicate, missing, unexpected and mismatched task IDs', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({}));
  for (const taskIds of ['', Array(51).fill('a').join(','), 'a,a',
    'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA,aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']) {
    await assert.rejects(run(getTasks, { taskIds }));
  }
  assert.equal(post.mock.callCount(), 0);
  for (const items of [[], [audioTask('a')], [audioTask('a'), null], [audioTask('a'), audioTask('a')],
    [audioTask('a'), audioTask('other')], [audioTask('a'), { ...audioTask('b'), response: { ...audioTask('b').response, task_id: 'other' } }]]) {
    post.mock.mockImplementation(async () => ({ items }));
    await assert.rejects(run(getTasks, { taskIds: 'a,b' }));
  }
  assert.equal(post.mock.callCount(), 6);
});

test('batch lookup keeps pending previews hidden and preserves completed VOX IDs', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ items: [
    { id: 'pending', finished_at: null, response: { task_id: 'pending', data: [{ state: 'processing', audio_url: 'https://example.test/preview.mp3' }] } },
    { id: 'vox', api_id: 'a8d46e2d-a042-4321-ab97-a5ab1d7fed5e', finished_at: 1,
      response: { success: true, task_id: 'vox', data: { id: 'vocal-id', status: 'complete' } } },
  ] }));
  const result = await run(getTasks, { taskIds: 'pending\nvox' });
  assert.equal(result.items[0].status, 'pending');
  assert.deepEqual(result.items[0].media_urls, []);
  assert.doesNotMatch(JSON.stringify(result.items[0]), /preview\.mp3/);
  assert.equal(result.items[1].status, 'succeeded');
  assert.equal(result.items[1].result.data.id, 'vocal-id');
  assert.equal(post.mock.callCount(), 1);
});

test('lyrics returns complete candidates without changing line breaks', async (t) => {
  const data = [{ text: '[Verse]\nHello', title: 'Hello', tags: ['folk'], status: 'complete' }];
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ success: true, task_id: 'lyrics', data, supplier: 'private' }));
  const result = await run(generateLyrics, { prompt: ' spring ', model: 'remi-v1' });
  assert.deepEqual(post.mock.calls[0].arguments[0], { token: 'offline-only', path: '/suno/lyrics', body: { prompt: 'spring', model: 'remi-v1' } });
  assert.deepEqual(result.data, data);
  assert.equal('supplier' in result, false);
  assert.equal(post.mock.callCount(), 1);
});

test('lyrics rejects invalid inputs, pending-only candidates and ambiguous responses', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ success: true, data: [{ status: 'processing', text: 'preview' }] }));
  await assert.rejects(run(generateLyrics, { prompt: ' ', model: 'default' }), /prompt/);
  await assert.rejects(run(generateLyrics, { prompt: 'song', model: 'unknown' }), /model/);
  assert.equal(post.mock.callCount(), 0);
  await assert.rejects(run(generateLyrics, { prompt: 'song', model: 'default' }), /lyric candidates/);
  post.mock.mockImplementation(async () => ({ success: false, error: 'private' }));
  await assert.rejects(run(generateLyrics, { prompt: 'song', model: 'default' }), /lyric candidates/);
  assert.equal(post.mock.callCount(), 2);
});

test('completed lyric and style tasks return text without requiring audio', () => {
  for (const [id, apiId, data] of [
    ['lyrics-task', 'c98fe4e5-73c0-462d-ad24-5080ee1fa01a', [{ text: '[Verse]\nHello', status: 'complete' }]],
    ['style-task', 'e5ff24c0-ae4e-46bb-93db-2d678610a8d3', { upsampled_tags: 'Warm folk' }],
  ]) {
    for (const knownApiId of [apiId, undefined]) {
      const result = sunoClient.normalizeTask({ taskId: id, body: { id, api_id: knownApiId,
        finished_at: 1, response: { success: true, task_id: id, data } } });
      assert.equal(result.status, 'succeeded');
      assert.deepEqual(result.result.data, data);
      assert.deepEqual(result.media_urls, []);
    }
  }
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'lyrics', body: { id: 'lyrics',
    api_id: 'c98fe4e5-73c0-462d-ad24-5080ee1fa01a', finished_at: 1,
    response: { success: true, task_id: 'lyrics', data: [] } } }), /no lyric text/);
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'style', body: { id: 'style',
    api_id: 'e5ff24c0-ae4e-46bb-93db-2d678610a8d3', finished_at: 1,
    response: { success: true, task_id: 'style', data: {} } } }), /no optimized style/);
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'song', body: { id: 'song',
    api_id: '09a26295-5972-4392-9318-dcd9b218f90d', finished_at: 1,
    response: { success: true, task_id: 'song', data: [{ text: 'not audio', state: 'complete' }] } } }), /no final audio/);
});

test('standard upload returns the completed audio ID; enhanced upload returns its pending task', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ success: true, task_id: 'upload-1', data: { audio_id: 'audio-1' } }));
  const done = await run(uploadAudio, { audioUrl: 'https://example.test/audio.mp3', mode: 'standard', personaId: 'voice' });
  assert.equal(done.status, 'succeeded');
  assert.equal(done.audio_id, 'audio-1');
  assert.deepEqual(post.mock.calls[0].arguments[0].body, { audio_url: 'https://example.test/audio.mp3', mode: 'standard', persona_id: 'voice' });
  post.mock.mockImplementation(async () => ({ task_id: 'upload-2', trace_id: 'trace' }));
  const pending = await run(uploadAudio, { audioUrl: 'https://example.test/audio.mp3', mode: 'enhanced', name: 'Reference' });
  assert.deepEqual(pending, { task_id: 'upload-2', status: 'pending', success: false });
  assert.deepEqual(post.mock.calls[1].arguments[0].body, { audio_url: 'https://example.test/audio.mp3', mode: 'enhanced', name: 'Reference' });
  assert.equal(post.mock.callCount(), 2);
});

test('invalid upload modes, URLs and ambiguous responses never retry', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({}));
  for (const props of [
    { audioUrl: 'file:///tmp/a.mp3' }, { audioUrl: 'https://user:pass@example.test/a.mp3' },
    { audioUrl: 'http://example.test/a.mp3', mode: 'enhanced', name: 'x' },
    { audioUrl: 'https://example.test/a.mp3', mode: 'enhanced' },
    { audioUrl: 'https://example.test/a.mp3', mode: 'enhanced', name: 'x', personaId: 'p' },
    { audioUrl: 'https://example.test/a.mp3', callbackUrl: 'http://example.test/callback' },
    { audioUrl: 'https://example.test/a.mp3', name: 'x'.repeat(101) },
  ]) await assert.rejects(run(uploadAudio, props));
  assert.equal(post.mock.callCount(), 0);
  await assert.rejects(run(uploadAudio, { audioUrl: 'https://example.test/a.mp3' }), /request history/);
  post.mock.mockImplementation(async () => ({ success: true, task_id: 'task', data: {} }));
  await assert.rejects(run(uploadAudio, { audioUrl: 'https://example.test/a.mp3' }), /request history/);
  assert.equal(post.mock.callCount(), 2);
});

test('completed uploads return an audio ID even if the API omits a media URL', () => {
  for (const apiId of ['8823cd83-54f6-4ea8-979a-7fa448577186', undefined]) {
    const result = sunoClient.normalizeTask({ taskId: 'upload', body: { id: 'upload', api_id: apiId,
      finished_at: 1, response: { success: true, task_id: 'upload', data: { audio_id: 'audio-1' } } } });
    assert.equal(result.status, 'succeeded');
    assert.equal(result.result.data.audio_id, 'audio-1');
    assert.deepEqual(result.media_urls, []);
  }
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'upload', body: { id: 'upload',
    api_id: '8823cd83-54f6-4ea8-979a-7fa448577186', finished_at: 1,
    response: { success: true, task_id: 'upload', data: { audio_url: 'https://example.test/a.mp3' } } } }), /no audio ID/);
  assert.throws(() => sunoClient.normalizeTask({ taskId: 'song', body: { id: 'song',
    api_id: '09a26295-5972-4392-9318-dcd9b218f90d', finished_at: 1,
    response: { success: true, task_id: 'song', data: { audio_id: 'not-an-upload' } } } }), /no final audio/);
});

test('cover chooses the correct source action and preserves custom inputs', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ task_id: 'cover-task' }));
  await run(coverAudio, { audioId: 'song', source: 'cover', model: 'chirp-v6', prompt: 'bright folk' });
  await run(coverAudio, { audioId: 'upload', source: 'upload_cover', model: 'chirp-v6', custom: true, lyric: 'Verse', style: 'jazz' });
  assert.deepEqual(post.mock.calls.map((call) => call.arguments[0].body), [
    { action: 'cover', audio_id: 'song', model: 'chirp-v6', instrumental: false, custom: false, prompt: 'bright folk', async: true },
    { action: 'upload_cover', audio_id: 'upload', model: 'chirp-v6', instrumental: false, custom: true, lyric: 'Verse', style: 'jazz', async: true },
  ]);
  await run(coverAudio, { audioId: 'song', model: 'chirp-v6' });
  assert.equal('prompt' in post.mock.calls[2].arguments[0].body, false);
  for (const props of [{ audioId: '', prompt: 'x' }, { audioId: 'song', prompt: 'x'.repeat(501) },
    { audioId: 'song', source: 'bad', prompt: 'x' }]) {
    await assert.rejects(run(coverAudio, props));
  }
  assert.equal(post.mock.callCount(), 3);
});

test('stem modes each submit once and preserve all finished tracks', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ task_id: 'stems-task' }));
  await run(separateStems, { audioId: 'song', mode: 'stems', model: 'chirp-v6' });
  await run(separateStems, { audioId: 'song', mode: 'all_stems', model: 'chirp-v6' });
  assert.deepEqual(post.mock.calls.map((call) => call.arguments[0].body), [
    { action: 'stems', audio_id: 'song', model: 'chirp-v6', async: true },
    { action: 'all_stems', audio_id: 'song', model: 'chirp-v6', async: true },
  ]);
  await assert.rejects(run(separateStems, { audioId: 'song', mode: 'bad' }), /mode/);
  assert.equal(post.mock.callCount(), 2);
  const result = sunoClient.normalizeTask({ taskId: 'stems-task', body: { id: 'stems-task', finished_at: 1,
    response: { success: true, task_id: 'stems-task', data: [
      { id: 'vocal', state: 'succeeded', audio_url: 'https://example.test/vocal.mp3' },
      { id: 'backing', state: 'succeeded', audio_url: 'https://example.test/backing.mp3' },
    ] } } });
  assert.deepEqual(result.media_urls, ['https://example.test/vocal.mp3', 'https://example.test/backing.mp3']);
});
