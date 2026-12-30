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

test('a denied publication locks access, explains recovery and never replays the write', async () => {
  const previous = globalThis.window;
  const target = new EventTarget();
  const events = [];
  target.addEventListener('univer-session-expired', event => events.push(event.detail));
  globalThis.window = target;
  try {
    for (const gateway of [false, true]) {
      let calls = 0;
      const fetcher = async () => {
        calls++;
        return new Response('private upstream detail', {status:401, headers:gateway
          ? {'content-type':'text/html; charset=utf-8'} : {'X-Univer-Access':'denied'}});
      };
      await assert.rejects(appApi('/api/media', {action:'publishUpload',id:'test-file',confirmShare:true}, {fetcher}),
        error => error.status === 401 && /envios pendentes/.test(error.message));
      assert.equal(calls,1);
      assert.equal(events.at(-1).gateway,gateway);
      assert(!JSON.stringify(events).includes('private upstream detail'));
    }
    assert.equal(events.length,2);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});
