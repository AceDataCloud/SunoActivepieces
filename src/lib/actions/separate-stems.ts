import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';
import { model, optionalText } from './audio-fields';

export const separateStems = createAction({
  name: 'separate_stems',
  displayName: 'Separate Suno stems',
  description: 'Submit one vocal/instrumental or multi-stem separation task.',
  auth: sunoAuth,
  props: {
    audioId: Property.ShortText({ displayName: 'Source audio ID', required: true,
      description: 'The result.data[].id of a finished song, not its task ID.' }),
    mode: Property.StaticDropdown({ displayName: 'Separation mode', required: true, defaultValue: 'stems',
      options: { options: [ { label: 'Vocals and instrumental', value: 'stems' }, { label: 'All available stems', value: 'all_stems' } ] } }),
    model,
  },
  async run(context) {
    const audioId = optionalText(context.propsValue.audioId)?.trim();
    const mode = context.propsValue.mode ?? 'stems';
    if (!audioId) throw new Error('A source audio ID is required.');
    if (mode !== 'stems' && mode !== 'all_stems') throw new Error('Choose a supported separation mode.');
    return sunoClient.submitAudio(context.auth.secret_text, {
      action: mode, audio_id: audioId, model: context.propsValue.model, async: true,
    });
  },
});
