import { createPiece } from '@activepieces/pieces-framework';

import { generateAudio } from './lib/actions/generate-audio';
import { generateCustomAudio } from './lib/actions/generate-custom-audio';
import { extendAudio } from './lib/actions/extend-audio';
import { concatAudio } from './lib/actions/concat-audio';
import { getTask } from './lib/actions/get-task';
import { optimizeStyle } from './lib/actions/optimize-style';
import { createVox } from './lib/actions/create-vox';
import { getTasks } from './lib/actions/get-tasks';
import { generateLyrics } from './lib/actions/generate-lyrics';
import { uploadAudio } from './lib/actions/upload-audio';
import { coverAudio } from './lib/actions/cover-audio';
import { separateStems } from './lib/actions/separate-stems';
import { sunoAuth } from './lib/auth';

export const suno = createPiece({
  displayName: 'Suno',
  description: 'Create, remix and separate Suno music, refine styles and query tasks through Ace Data Cloud.',
  logoUrl: 'https://cdn.acedata.cloud/l3ffw7.jpg',
  authors: ['Ace Data Cloud'],
  minimumSupportedRelease: '0.92.2',
  auth: sunoAuth,
  actions: [generateAudio, generateCustomAudio, extendAudio, concatAudio, optimizeStyle, createVox,
    generateLyrics, uploadAudio, coverAudio, separateStems, getTask, getTasks],
  triggers: [],
});
