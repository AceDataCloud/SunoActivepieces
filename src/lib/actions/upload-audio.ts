import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';

function webUrl(value: unknown, label: string, httpsOnly: boolean): string {
  if (typeof value !== 'string' || !value.trim() || !URL.canParse(value.trim())) {
    throw new Error(`Enter a valid ${label}.`);
  }
  const text = value.trim();
  const url = new URL(text);
  if (!['http:', 'https:'].includes(url.protocol) || (httpsOnly && url.protocol !== 'https:') ||
      !url.hostname || url.username || url.password) {
    throw new Error(`${label} must be ${httpsOnly ? 'an HTTPS' : 'an HTTP or HTTPS'} URL without credentials.`);
  }
  return text;
}

export const uploadAudio = createAction({
  name: 'upload_audio',
  displayName: 'Upload a Suno reference audio',
  description: 'Upload a publicly reachable reference audio and return its audio or task ID.',
  auth: sunoAuth,
  props: {
    audioUrl: Property.ShortText({ displayName: 'Audio URL', required: true,
      description: 'A publicly accessible URL for audio you are authorized to use.' }),
    mode: Property.StaticDropdown({ displayName: 'Upload mode', required: true, defaultValue: 'standard',
      options: { options: [ { label: 'Standard', value: 'standard' }, { label: 'Enhanced', value: 'enhanced' } ] } }),
    name: Property.ShortText({ displayName: 'Audio name', required: false,
      description: 'Required for enhanced upload; 1–100 characters.' }),
    personaId: Property.ShortText({ displayName: 'Persona ID', required: false,
      description: 'Optional for standard mode only; use the same service channel as the voice.' }),
    callbackUrl: Property.ShortText({ displayName: 'Callback URL', required: false,
      description: 'Optional public HTTPS webhook for the completed upload.' }),
  },
  async run(context) {
    const values = context.propsValue;
    const mode = values.mode ?? 'standard';
    if (mode !== 'standard' && mode !== 'enhanced') throw new Error('Choose a supported upload mode.');
    const audioUrl = webUrl(values.audioUrl, 'Audio URL', mode === 'enhanced');
    const name = typeof values.name === 'string' ? values.name.trim() : '';
    const personaId = typeof values.personaId === 'string' ? values.personaId.trim() : '';
    if (mode === 'enhanced' && !name) throw new Error('An audio name is required for enhanced upload.');
    if (name.length > 100) throw new Error('Audio name must be at most 100 characters.');
    if (mode === 'enhanced' && personaId) throw new Error('Persona ID is supported only in standard upload mode.');
    const callback = values.callbackUrl ? webUrl(values.callbackUrl, 'Callback URL', true) : '';
    const response = await sunoClient.postSuno({
      token: context.auth.secret_text,
      path: '/suno/upload',
      body: { audio_url: audioUrl, mode, ...(name ? { name } : {}),
        ...(personaId ? { persona_id: personaId } : {}), ...(callback ? { callback_url: callback } : {}) },
    });
    return sunoClient.normalizeUpload(response);
  },
});
