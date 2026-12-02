import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';
import { optionalText } from './audio-fields';

export const concatAudio = createAction({
  name: 'concat_audio',
  displayName: 'Join Suno audio clips',
  description: 'Submit one join task to create the full song from the last finished continuation clip.',
  auth: sunoAuth,
  props: {
    audioId: Property.ShortText({
      displayName: 'Last continuation audio ID', required: true,
      description: 'Use result.data[].id from the finished extension, not its task ID.',
    }),
  },
  async run(context) {
    const audioId = optionalText(context.propsValue.audioId)?.trim();
    if (!audioId) throw new Error('The last continuation audio ID is required.');
    return sunoClient.submitAudio(context.auth.secret_text, { action: 'concat', audio_id: audioId, async: true });
  },
});
