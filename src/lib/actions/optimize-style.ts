import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';

export const optimizeStyle = createAction({
  name: 'optimize_style',
  displayName: 'Optimize Suno style',
  description: 'Refine a music-style prompt and return the resulting style text.',
  auth: sunoAuth,
  props: {
    prompt: Property.LongText({
      displayName: 'Style prompt',
      description: 'Describe the music style to refine.',
      required: true,
    }),
  },
  async run(context) {
    const prompt = typeof context.propsValue.prompt === 'string' ? context.propsValue.prompt.trim() : '';
    if (!prompt) throw new Error('A style prompt is required.');
    const response = await sunoClient.postSuno({
      token: context.auth.secret_text,
      path: '/suno/style',
      body: { prompt },
    });
    return sunoClient.normalizeStyle(response);
  },
});
