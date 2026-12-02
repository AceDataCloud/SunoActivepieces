import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';
import { checkLength, customFields, instrumental, lyric, lyricPrompt, model, optionalText, style, title } from './audio-fields';

export const extendAudio = createAction({
  name: 'extend_audio',
  displayName: 'Extend Suno audio',
  description: 'Submit one continuation from an existing audio ID; join the resulting clip to obtain the full track.',
  auth: sunoAuth,
  props: {
    audioId: Property.ShortText({
      displayName: 'Original audio ID', required: true,
      description: 'The result.data[].id of a finished song, not the creation task ID.',
    }),
    continueAt: Property.Number({
      displayName: 'Continue at (seconds)', required: true,
      description: 'A number greater than zero; decimals are supported.',
    }),
    model, instrumental,
    custom: Property.Checkbox({
      displayName: 'Custom lyrics and style', required: false, defaultValue: false,
      description: 'Enable for lyrics, a lyric prompt, style or title; otherwise provide a music description.',
    }),
    prompt: Property.LongText({
      displayName: 'Music description', required: false,
      description: 'Required for a non-custom continuation. Guides the new segment only.',
    }),
    lyric, lyricPrompt, style, title,
  },
  async run(context) {
    const values = context.propsValue;
    const audioId = optionalText(values.audioId)?.trim();
    if (!audioId) throw new Error('An original audio ID is required.');
    if (!Number.isFinite(values.continueAt) || values.continueAt <= 0) {
      throw new Error('Continue at must be a number greater than zero.');
    }
    const prompt = optionalText(values.prompt);
    const custom = values.custom ?? false;
    let fields: Record<string, unknown>;
    if (custom) {
      if (prompt) throw new Error('Use lyrics or a lyric prompt instead of a music description in custom mode.');
      fields = customFields(values);
    } else {
      if (!prompt) throw new Error('A music description is required for a non-custom continuation.');
      checkLength(prompt, 500, 'Music description');
      if ([values.lyric, values.lyricPrompt, values.style, values.title].some(optionalText)) {
        throw new Error('Enable custom mode to use lyrics, a lyric prompt, style or title.');
      }
      fields = { prompt };
    }
    const body = {
      action: 'extend', audio_id: audioId, continue_at: values.continueAt,
      model: values.model, instrumental: values.instrumental ?? false, custom,
      ...fields, async: true,
    };
    return sunoClient.submitAudio(context.auth.secret_text, body);
  },
});
