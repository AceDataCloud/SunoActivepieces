import { PieceAuth } from '@activepieces/pieces-framework';

export const sunoAuth = PieceAuth.SecretText({
  displayName: 'Ace Data Cloud API key',
  description: 'Register or sign in at [Applications](https://platform.acedata.cloud/console/applications?utm_source=activepieces&utm_medium=referral&utm_campaign=evergreen). On the General Application card, select Create API Key first if no key appears. Then click the copy button beside API KEY. For a separate key, use Manage Keys → Create. Check service permissions and current pricing. If restricting Allowed APIs, include /suno/audios and /suno/tasks, plus /suno/style, /suno/vox, /suno/lyrics and /suno/upload when using those actions. If the General Application balance is low, click Top Up on that card. Paste only the API key without Bearer; a platform management token is not a generation key.',
  required: true,
});
