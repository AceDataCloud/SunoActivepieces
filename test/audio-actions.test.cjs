const assert = require('node:assert/strict');
const test = require('node:test');
const { sunoClient } = require('../dist/src/lib/common/client.js');
const { generateAudio } = require('../dist/src/lib/actions/generate-audio.js');
const { generateCustomAudio } = require('../dist/src/lib/actions/generate-custom-audio.js');
const { extendAudio } = require('../dist/src/lib/actions/extend-audio.js');
const { concatAudio } = require('../dist/src/lib/actions/concat-audio.js');
const { getTask } = require('../dist/src/lib/actions/get-task.js');
const catalog = require('./fixtures/suno-audio-api-catalog.json');

const auth = { secret_text: 'offline-only' };
const run = (action, propsValue) => action.run({ auth, propsValue });

test('model choices match the public catalog snapshot and identify legacy versions', () => {
  for (const action of [generateAudio, generateCustomAudio, extendAudio]) {
    const options = action.props.model.options.options;
    assert.deepEqual(new Set(options.map(option => option.value)), new Set(catalog.models));
    assert.deepEqual(new Set(options.filter(option => option.label.includes('legacy')).map(option => option.value)),
      new Set(catalog.legacy_models));
  }
  assert(['generate', 'extend', 'concat'].every(action => catalog.actions.includes(action)));
});

test('custom lyrics, style, title and target duration submit exactly once', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ task_id: 'create-task' }));
  const result = await run(generateCustomAudio, { model: 'chirp-v6', instrumental: false,
    lyric: '[Verse]\nKeep the line breaks', lyricPrompt: 'ignored when lyrics are present',
    style: 'dream pop', title: 'Sunrise', duration: 60 });
  assert.deepEqual(result, { task_id: 'create-task', status: 'pending', success: false });
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(post.mock.calls[0].arguments[0], { token: 'offline-only', path: '/suno/audios', body: {
    action: 'generate', custom: true, model: 'chirp-v6', instrumental: false,
    lyric: '[Verse]\nKeep the line breaks', style: 'dream pop', title: 'Sunrise', duration: 60, async: true,
  } });
});

test('custom lyric prompts and instrumental creation remain separate', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ task_id: 'task' }));
  await run(generateCustomAudio, { model: 'chirp-v6', lyricPrompt: 'A song about spring' });
  await run(generateCustomAudio, { model: 'chirp-v6', instrumental: true, style: 'ambient' });
  assert.deepEqual(post.mock.calls.map(call => call.arguments[0].body), [
    { action: 'generate', custom: true, model: 'chirp-v6', instrumental: false, lyric_prompt: 'A song about spring', async: true },
    { action: 'generate', custom: true, model: 'chirp-v6', instrumental: true, style: 'ambient', async: true },
  ]);
});

test('extend uses the audio ID and preserves the fractional continuation boundary', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ task_id: 'extension-task' }));
  const result = await run(extendAudio, { audioId: ' clip-id ', continueAt: 12.5, model: 'chirp-v6',
    custom: false, instrumental: false, prompt: 'A brighter chorus' });
  assert.equal(result.task_id, 'extension-task');
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(post.mock.calls[0].arguments[0].body, { action: 'extend', audio_id: 'clip-id',
    continue_at: 12.5, model: 'chirp-v6', instrumental: false, custom: false, prompt: 'A brighter chorus', async: true });
});

test('custom extension forwards lyrics and joins the returned clip in a separate submission', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ task_id: 'task' }));
  await run(extendAudio, { audioId: 'original-clip', continueAt: 5, model: 'chirp-v6-mini', custom: true,
    lyric: 'new verse', style: 'jazz', title: 'New verse' });
  await run(concatAudio, { audioId: 'finished-extension-clip' });
  assert.deepEqual(post.mock.calls.map(call => call.arguments[0].body), [
    { action: 'extend', audio_id: 'original-clip', continue_at: 5, model: 'chirp-v6-mini', instrumental: false,
      custom: true, lyric: 'new verse', style: 'jazz', title: 'New verse', async: true },
    { action: 'concat', audio_id: 'finished-extension-clip', async: true },
  ]);
});

test('invalid inputs never reach the billable API', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ task_id: 'task' }));
  for (const props of [
    { model: 'chirp-v6' }, { model: 'chirp-v6', lyric: ' ' },
    { model: 'chirp-v6', instrumental: true, lyric: 'ignored lyrics' },
    { model: 'chirp-v6', lyric: 'song', duration: 9 },
    { model: 'chirp-v6', lyric: 'song', duration: 10.5 },
    { model: 'chirp-v6', lyric: 'x'.repeat(5001) },
    { model: 'chirp-v6', lyric: 'song', title: 'x'.repeat(101) },
    { model: 'chirp-v6', lyric: 'song', style: 'x'.repeat(1001) },
  ]) await assert.rejects(run(generateCustomAudio, props));
  for (const props of [
    { audioId: '', continueAt: 5, prompt: 'x' }, { audioId: 'clip', continueAt: 0, prompt: 'x' },
    { audioId: 'clip', continueAt: Infinity, prompt: 'x' }, { audioId: 'clip', continueAt: 5 },
    { audioId: 'clip', continueAt: 5, prompt: 'x', lyric: 'not simple' },
    { audioId: 'clip', continueAt: 5, custom: true },
    { audioId: 'clip', continueAt: 5, custom: true, prompt: 'x', lyric: 'x' },
    { audioId: 'clip', continueAt: 5, prompt: 'x'.repeat(501) },
  ]) await assert.rejects(run(extendAudio, props));
  await assert.rejects(run(concatAudio, { audioId: ' ' }));
  assert.equal(post.mock.callCount(), 0);
});

test('simple creation remains compatible and ambiguous submission is never retried', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ task_id: 'task' }));
  await run(generateAudio, { prompt: 'calm piano', model: 'chirp-v6', instrumental: true, duration: 10 });
  assert.deepEqual(post.mock.calls[0].arguments[0].body, { action: 'generate', prompt: 'calm piano',
    model: 'chirp-v6', instrumental: true, duration: 10, async: true });
  post.mock.mockImplementation(async () => ({}));
  await assert.rejects(run(concatAudio, { audioId: 'clip' }), /request history/);
  post.mock.mockImplementation(async () => { throw new Error('HTTP 429'); });
  await assert.rejects(run(extendAudio, { audioId: 'clip', continueAt: 2, model: 'chirp-v6', prompt: 'x' }), /429/);
  assert.equal(post.mock.callCount(), 3);
});

test('lookup queries only the original task ID and exposes the finished clip ID', async (t) => {
  const post = t.mock.method(sunoClient, 'postSuno', async () => ({ id: 'task', finished_at: 1700000000,
    response: { task_id: 'task', success: true, data: [{ id: 'clip', state: 'succeeded', audio_url: 'https://example.test/final.mp3' }] } }));
  const result = await run(getTask, { taskId: ' task ' });
  assert.deepEqual(post.mock.calls[0].arguments[0], { token: 'offline-only', path: '/suno/tasks',
    body: { action: 'retrieve', id: 'task' } });
  assert.equal(result.status, 'succeeded');
  assert.equal(result.result.data[0].id, 'clip');
});

test('all examples keep an empty connection, no submission retry and the same-task mapping', () => {
  const piece = require('../dist/src/index.js').suno;
  for (const [file, action] of [
    ['suno-quickstart.json', 'generate_audio'],
    ['suno-custom-quickstart.json', 'generate_custom_audio'],
    ['suno-extend-quickstart.json', 'extend_audio'],
    ['suno-concat-quickstart.json', 'concat_audio'],
    ['suno-vox-quickstart.json', 'create_vox'],
    ['suno-upload-quickstart.json', 'upload_audio'],
    ['suno-cover-quickstart.json', 'cover_audio'],
    ['suno-stems-quickstart.json', 'separate_stems'],
  ]) {
    const example = require('../examples/' + file);
    const first = example.flows[0].trigger.nextAction;
    const second = first.nextAction;
    assert(piece.getAction(action));
    assert.equal(first.settings.actionName, action);
    assert.equal(second.settings.actionName, 'get_task');
    for (const step of [first, second]) {
      assert.equal(step.settings.pieceVersion, require('../package.json').version);
      assert.equal(step.settings.input.auth, '');
      assert.equal(step.settings.errorHandlingOptions.retryOnFailure.value, false);
    }
    assert.equal(second.settings.input.taskId, "{{step_1['output']['task_id']}}");
    assert.equal(second.nextAction, undefined);
  }
});

test('style, lyrics and batch examples are credential-free and never retry', () => {
  const piece = require('../dist/src/index.js').suno;
  for (const [file, action] of [['suno-style-quickstart.json', 'optimize_style'],
    ['suno-lyrics-quickstart.json', 'generate_lyrics'], ['suno-batch-quickstart.json', 'get_tasks']]) {
    const example = require('../examples/' + file);
    const step = example.flows[0].trigger.nextAction;
    assert(piece.getAction(action));
    assert.equal(step.settings.actionName, action);
    assert.equal(step.settings.pieceVersion, require('../package.json').version);
    assert.equal(step.settings.input.auth, '');
    assert.equal(step.settings.errorHandlingOptions.retryOnFailure.value, false);
    assert.equal(step.nextAction, undefined);
  }
});
