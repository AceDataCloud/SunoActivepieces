import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';
import { customFields, instrumental, lyric, lyricPrompt, model, style, title } from './audio-fields';

export const generateCustomAudio = createAction({
  name: 'generate_custom_audio',
  displayName: 'Create custom Suno audio task',
  description: 'Submit one custom music task using lyrics, a lyric prompt, style and title.',
  auth: sunoAuth,
  props: {
    model, instrumental, lyric, lyricPrompt, style, title,
    duration: Property.Number({
      displayName: 'Target duration in seconds', required: false,
      description: 'Optional integer from 10 to 360; the actual duration may differ.',
    }),
  },
  async run(context) {
    const values = context.propsValue;
    const duration = values.duration;
    if (duration != null && (!Number.isInteger(duration) || duration < 10 || duration > 360)) {
      throw new Error('Target duration must be a whole number from 10 to 360 seconds.');
    }
    const body = {
      action: 'generate', custom: true, model: values.model,
      instrumental: values.instrumental ?? false,
      ...customFields(values),
      ...(duration == null ? {} : { duration }),
      async: true,
    };
    return sunoClient.submitAudio(context.auth.secret_text, body);
  },
});
