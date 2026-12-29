import test from 'node:test';
import assert from 'node:assert/strict';
import {appApi} from '../services/appApi.ts';

test('session expiry is signalled even without a JSON body, only on 401', async () => {
  const previous = globalThis.window;
  const target = new EventTarget();
  let expired = 0;
  target.addEventListener('univer-session-expired', () => expired++);
  globalThis.window = target;
  try {
    for (const status of [403, 401]) {
      await assert.rejects(appApi('/api/media', {}, {
        fetcher: async () => new Response(null, {status}),
      }));
      assert.equal(expired, status === 401 ? 1 : 0);
    }
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});
