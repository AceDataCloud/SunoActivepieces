import { createPiece } from '@activepieces/pieces-framework';

import { generateAudio } from './lib/actions/generate-audio';
import { generateCustomAudio } from './lib/actions/generate-custom-audio';
import { extendAudio } from './lib/actions/extend-audio';
import { concatAudio } from './lib/actions/concat-audio';
import { getTask } from './lib/actions/get-task';
import { optimizeStyle } from './lib/actions/optimize-style';
import { createVox } from './lib/actions/create-vox';
import { sunoAuth } from './lib/auth';

export const suno = createPiece({
  displayName: 'Suno',
  description: 'Create Suno music, refine styles and extract vocal segments through Ace Data Cloud.',
  logoUrl: 'https://cdn.acedata.cloud/l3ffw7.jpg',
  authors: ['Ace Data Cloud'],
  minimumSupportedRelease: '0.92.2',
  auth: sunoAuth,
  actions: [generateAudio, generateCustomAudio, extendAudio, concatAudio, optimizeStyle, createVox, getTask],
  triggers: [],
});
