import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';

export const createVox = createAction({
  name: 'create_vox',
  displayName: 'Extract a Suno vocal segment',
  description: 'Submit one short vocal segment extraction and return its task ID.',
  auth: sunoAuth,
  props: {
    audioId: Property.ShortText({
      displayName: 'Source audio ID',
      description: 'The result.data[].id of a finished Suno song, not its task ID.',
      required: true,
    }),
    vocalStart: Property.Number({
      displayName: 'Start (seconds)',
      description: 'A non-negative time in the source audio. Decimals are supported.',
      required: true,
    }),
    vocalEnd: Property.Number({
      displayName: 'End (seconds)',
      description: 'Must be after Start and less than 30 seconds from it.',
      required: true,
    }),
  },
  async run(context) {
    const audioId = typeof context.propsValue.audioId === 'string' ? context.propsValue.audioId.trim() : '';
    const start = context.propsValue.vocalStart;
    const end = context.propsValue.vocalEnd;
    if (!audioId) throw new Error('A source audio ID is required.');
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end - start >= 30) {
      throw new Error('Enter a non-negative vocal range shorter than 30 seconds, with end after start.');
    }
    return sunoClient.submitVox(context.auth.secret_text, {
      audio_id: audioId,
      vocal_start: start,
      vocal_end: end,
      async: true,
    });
  },
});
