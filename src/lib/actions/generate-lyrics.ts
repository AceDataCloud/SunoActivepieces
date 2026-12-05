import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';

export const generateLyrics = createAction({
  name: 'generate_lyrics',
  displayName: 'Generate Suno lyrics',
  description: 'Generate lyric candidates from a prompt and return the completed text.',
  auth: sunoAuth,
  props: {
    prompt: Property.LongText({ displayName: 'Lyric prompt', required: true }),
    model: Property.StaticDropdown({
      displayName: 'Lyric model', required: true, defaultValue: 'default',
      options: { options: [
        { label: 'Default', value: 'default' },
        { label: 'Remi v1', value: 'remi-v1' },
      ] },
    }),
  },
  async run(context) {
    const prompt = typeof context.propsValue.prompt === 'string' ? context.propsValue.prompt.trim() : '';
    const model = context.propsValue.model ?? 'default';
    if (!prompt) throw new Error('A lyric prompt is required.');
    if (model !== 'default' && model !== 'remi-v1') throw new Error('Choose a supported lyric model.');
    const response = await sunoClient.postSuno({
      token: context.auth.secret_text,
      path: '/suno/lyrics',
      body: { prompt, model },
    });
    return sunoClient.normalizeLyrics(response);
  },
});
