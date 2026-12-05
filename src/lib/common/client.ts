import { httpClient } from '../secure-http';

async function postSuno({
  token,
  path,
  body,
}: {
  token: string;
  path: '/suno/audios' | '/suno/tasks' | '/suno/style' | '/suno/vox';
  body: Record<string, unknown>;
}): Promise<unknown> {
  const response = await httpClient.sendRequest<unknown>({
    method: 'POST',
    url: `https://api.acedata.cloud${path}`,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body,
    retries: 0,
  });
  return response.body;
}

async function submitAudio(token: string, body: Record<string, unknown>) {
  const response = await sunoClient.postSuno({ token, path: '/suno/audios', body });
  if (record(response).success === false) {
    throw new Error('The task was not accepted. Inspect request history before submitting again.');
  }
  const taskId = taskIdFromSubmission(response);
  if (!taskId) {
    throw new Error('No task ID was returned. Inspect request history before submitting again.');
  }
  return { task_id: taskId, status: 'pending', success: false };
}

async function submitVox(token: string, body: Record<string, unknown>) {
  const response = await sunoClient.postSuno({ token, path: '/suno/vox', body });
  const value = record(response);
  const taskId = taskIdFromSubmission(response).trim();
  if (value.success === false || value.error || !taskId) {
    throw new Error('No vocal task ID was confirmed. Inspect request history before submitting again.');
  }
  return { task_id: taskId, status: 'pending', success: false };
}

function normalizeStyle(body: unknown): unknown {
  const value = record(body);
  const tags = record(value.data).upsampled_tags;
  if (value.success !== true || value.error || typeof tags !== 'string' || !tags.trim()) {
    throw new Error('Suno did not return an optimized style. Inspect request history before trying again.');
  }
  return sanitize(value, false);
}

function normalizeTask({ body, taskId }: { body: unknown; taskId: string }): TaskResult {
  const envelope = record(body);
  if (Object.keys(envelope).length === 0) {
    throw new Error('Task not found. Check the original task ID and its retention window.');
  }
  const payload = parsePayload('response' in envelope ? envelope.response : body);
  const values = record(payload);
  const returnedId = stringValue(envelope.id);
  const resultId = stringValue(values.task_id);
  if ((returnedId && !sameTaskId(returnedId, taskId)) || (resultId && !sameTaskId(resultId, taskId))) {
    throw new Error('The response did not match the requested original task.');
  }
  const envelopeTrace = stringValue(envelope.trace_id);
  const resultTrace = stringValue(values.trace_id);
  if (envelopeTrace && resultTrace && envelopeTrace !== resultTrace) {
    throw new Error('The response did not match the original task trace.');
  }
  const states = collectStates(payload);
  const failed = states.some((state) => FAILED_STATES.has(state)) || hasFailure(payload) || Boolean(envelope.error);
  const taskRecord = 'id' in envelope || 'response' in envelope || 'created_at' in envelope || 'finished_at' in envelope;
  const hasFinish = envelope.finished_at !== undefined && envelope.finished_at !== null && envelope.finished_at !== '';
  const unfinished = taskRecord && !hasFinish;
  const data = record(values.data);
  const apiId = stringValue(envelope.api_id).toLowerCase();
  const isVox = apiId === VOX_API_ID || (!apiId && (
    'vocal_audio_url' in data ||
    (Boolean(stringValue(data.source_clip_id)) && 'vocal_start_s' in data && 'vocal_end_s' in data)
  ));
  const hasResult = isVox ? Boolean(stringValue(data.id).trim()) : collectAudioUrls(payload).length > 0;
  const completeStates = states.length === 0 || states.every((state) => COMPLETE_STATES.has(state));
  const finished =
    !unfinished && !failed && hasResult && completeStates && (hasFinish || states.length > 0);
  if (!unfinished && !failed && completeStates && !hasResult && (hasFinish || states.length > 0)) {
    throw new Error(isVox
      ? 'The finished vocal extraction has no vocal ID. Inspect the original task and trace.'
      : 'The finished task has no final audio. Inspect the original task and trace.');
  }
  const traceId = resultTrace || envelopeTrace;

  return {
    task_id: taskId,
    status: failed && !unfinished ? 'failed' : finished ? 'succeeded' : 'pending',
    success: finished,
    trace_id: traceId,
    media_urls: finished ? collectMediaUrls(payload) : [],
    result: sanitize(payload, !finished),
  };
}

function taskIdFromSubmission(body: unknown): string {
  const value = record(body);
  const nestedTask = record(value.task);
  return stringValue(value.task_id) || stringValue(nestedTask.id);
}

function parsePayload(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function sameTaskId(a: string, b: string): boolean {
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  return uuid.test(a) && uuid.test(b) ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function collectStates(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(collectStates);
  }
  if (value === null || typeof value !== 'object') {
    return [];
  }
  const item = record(value);
  return [
    ...['state', 'status'].flatMap((key) => {
      const state = stringValue(item[key]);
      return state ? [state.toLowerCase()] : [];
    }),
    ...['data', 'content', 'task'].flatMap((key) => collectStates(item[key])),
  ];
}

function hasFailure(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(hasFailure);
  }
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const item = record(value);
  return Boolean(item.error) ||
    (item.success === false && !['pending', 'running', 'processing'].includes(stringValue(item.status || item.state).toLowerCase())) ||
    ['data', 'content', 'task'].some((key) => hasFailure(item[key]));
}

function collectMediaUrls(value: unknown): string[] {
  if (Array.isArray(value)) {
    return [...new Set(value.flatMap(collectMediaUrls))];
  }
  if (value === null || typeof value !== 'object') {
    return [];
  }
  const item = record(value);
  const urls = Object.entries(item).flatMap(([key, child]) => {
    if (['audio_url', 'vocal_audio_url', 'file_url', 'video_url', 'url'].includes(key) && typeof child === 'string') {
      return child.startsWith('https://') ? [child] : [];
    }
    return collectMediaUrls(child);
  });
  return [...new Set(urls)];
}

function collectAudioUrls(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(collectAudioUrls);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(record(value)).flatMap(([key, child]) => {
    if (['audio_url', 'file_url'].includes(key) && typeof child === 'string') {
      return child.startsWith('https://') ? [child] : [];
    }
    return collectAudioUrls(child);
  });
}

function sanitize(value: unknown, hideMedia: boolean): unknown {
  if (Array.isArray(value)) {
    return value.map((child) => sanitize(child, hideMedia));
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SENSITIVE_KEYS.has(key.toLowerCase()) && !SENSITIVE_KEY_PATTERN.test(key))
      .filter(([key]) => !hideMedia || !/(^url$|_url$)/i.test(key))
      .map(([key, child]) => [key, key === 'error' ? 'Task failed; inspect its task or trace ID.' : sanitize(child, hideMedia)]),
  );
}

export const sunoClient = { postSuno, submitAudio, submitVox, normalizeStyle, normalizeTask, taskIdFromSubmission };

const VOX_API_ID = 'a8d46e2d-a042-4321-ab97-a5ab1d7fed5e';
const COMPLETE_STATES = new Set(['complete', 'completed', 'succeeded', 'succeed', 'success', 'finished']);
const FAILED_STATES = new Set(['failed', 'error', 'cancelled', 'canceled', 'rejected']);
const SENSITIVE_KEYS = new Set([
  'request', 'request_body', 'user_id', 'actor_user_id', 'credential_id', 'authorization_id',
  'application_id', 'api_key', 'access_token', 'refresh_token', 'authorization', 'headers',
  'supplier', 'supplier_id', 'provider_route', 'upstream', 'upstream_model', 'actual_model', 'secret',
]);
const SENSITIVE_KEY_PATTERN = /(^internal(?:_|$)|supplier|upstream|(?:^|_)secret(?:_|$))/i;

export type TaskResult = {
  task_id: string;
  status: 'pending' | 'succeeded' | 'failed';
  success: boolean;
  trace_id: string;
  media_urls: string[];
  result: unknown;
};
