import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';
import { checkLength, instrumental, lyric, lyricPrompt, model, optionalText, style, title } from './audio-fields';

export const coverAudio = createAction({
  name: 'cover_audio',
  displayName: 'Create a Suno cover',
  description: 'Submit one cover of a finished Suno song or uploaded reference.',
  auth: sunoAuth,
  props: {
    audioId: Property.ShortText({ displayName: 'Source audio ID', required: true,
      description: 'Use a finished song ID or the audio_id from a completed upload, not the task ID.' }),
    source: Property.StaticDropdown({ displayName: 'Source type', required: true, defaultValue: 'cover',
      options: { options: [ { label: 'Suno song', value: 'cover' }, { label: 'Uploaded reference', value: 'upload_cover' } ] } }),
    model, instrumental,
    custom: Property.Checkbox({ displayName: 'Custom lyrics and style', required: false, defaultValue: false }),
    prompt: Property.LongText({ displayName: 'Music description', required: false,
      description: 'Optional prompt used when custom mode is off.' }),
    lyric, lyricPrompt, style, title,
  },
  async run(context) {
    const values = context.propsValue;
    const audioId = optionalText(values.audioId)?.trim();
    const action = values.source ?? 'cover';
    if (!audioId) throw new Error('A source audio ID is required.');
    if (action !== 'cover' && action !== 'upload_cover') throw new Error('Choose a supported source type.');
    const prompt = optionalText(values.prompt);
    const lyrics = optionalText(values.lyric);
    const lyricsPrompt = optionalText(values.lyricPrompt);
    const musicStyle = optionalText(values.style);
    const songTitle = optionalText(values.title);
    checkLength(prompt, 500, 'Music description');
    checkLength(lyrics, 5000, 'Lyrics');
    checkLength(musicStyle, 1000, 'Music style');
    checkLength(songTitle, 100, 'Title');
    return sunoClient.submitAudio(context.auth.secret_text, {
      action, audio_id: audioId, model: values.model, instrumental: values.instrumental ?? false,
      custom: values.custom ?? false, ...(prompt ? { prompt } : {}), ...(lyrics ? { lyric: lyrics } : {}),
      ...(lyricsPrompt ? { lyric_prompt: lyricsPrompt } : {}), ...(musicStyle ? { style: musicStyle } : {}),
      ...(songTitle ? { title: songTitle } : {}), async: true,
    });
  },
});
