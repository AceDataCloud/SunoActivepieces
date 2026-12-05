import { createAction, Property } from '@activepieces/pieces-framework';

import { sunoAuth } from '../auth';
import { sunoClient } from '../common/client';

export const getTasks = createAction({
  name: 'get_tasks',
  displayName: 'Get multiple Suno tasks',
  description: 'Retrieve up to 50 existing task IDs in one request.',
  auth: sunoAuth,
  props: {
    taskIds: Property.LongText({
      displayName: 'Task IDs',
      description: 'Enter distinct task IDs, separated by commas or new lines.',
      required: true,
    }),
  },
  async run(context) {
    const ids = sunoClient.parseTaskIds(context.propsValue.taskIds);
    const response = await sunoClient.postSuno({
      token: context.auth.secret_text,
      path: '/suno/tasks',
      body: { action: 'retrieve_batch', ids },
    });
    return sunoClient.normalizeTasks(response, ids);
  },
});
