import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';
import { checkLength, model as modelField } from './audio-fields';

export const generateAudio = createAction({
  name: 'generate_audio',
  displayName: 'Create Suno audio task',
  description: 'Submit one music generation and return its task ID. This action does not wait for the final audio.',
  auth: sunoAuth,
  props: {
    prompt: Property.LongText({
      displayName: 'Music description',
      description: 'Describe the music to generate. Use Get Suno task with the returned task ID to check the result.',
      required: true,
    }),
    model: modelField,
    instrumental: Property.Checkbox({
      displayName: 'Instrumental only',
      required: false,
      defaultValue: true,
    }),
    duration: Property.Number({
      displayName: 'Target duration in seconds',
      description: 'Optional target from 10 to 360 seconds; actual duration may differ.',
      required: false,
    }),
  },
  async run(context) {
    const { prompt, model, instrumental, duration } = context.propsValue;
    if (!prompt?.trim()) throw new Error('A music description is required.');
    checkLength(prompt, 500, 'Music description');
    if (duration != null && (!Number.isInteger(duration) || duration < 10 || duration > 360)) {
      throw new Error('Target duration must be a whole number from 10 to 360 seconds.');
    }
    return sunoClient.submitAudio(context.auth.secret_text, {
      action: 'generate',
      prompt,
      model,
      instrumental: instrumental ?? false,
      ...(duration == null ? {} : { duration }),
      async: true,
    });
  },
});
