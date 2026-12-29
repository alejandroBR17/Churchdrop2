import test from 'node:test';
import assert from 'node:assert/strict';
import {createMediaHandler} from '../server/mediaApi.mjs';
import {fetchFilesFromScript, clearOperatorData, getPendingUploads, getCachedFiles} from '../services/churchService.ts';
import {indexLibraryDays} from '../services/libraryDays.ts';

const photo = {id: 'photo-01', name: 'Foto.jpg', mimeType: 'image/jpeg', size: '512',
  appProperties: {sharing: 'link', uploadedAt: '2026-01-01T01:00:00Z'}};
const pending = {...photo, id: 'pending-01', appProperties: {sharing: 'pending', expectedSize: '512'}};

function isolated(t, fetcher) {
  const original = globalThis.fetch;
  clearOperatorData();
  globalThis.fetch = fetcher;
  t.after(() => {clearOperatorData(); globalThis.fetch = original;});
}

test('unchanged pages still check access, follow fresh cursors and update pending uploads', async t => {
  let authorized = 0, cursor = 'first', size = '0', name = 'Second.jpg';
  const replies = [];
  const handler = createMediaHandler({
    authorize: async () => {authorized++;},
    drive: async operation => {
      if (!operation.pageToken) return {files: [photo], nextPageToken: cursor};
      assert.equal(operation.pageToken, cursor);
      return {files: [{...photo, id: 'photo-02', name}, {...pending, size}]};
    },
  });
  isolated(t, async (url, init) => {
    const response = await handler(new Request('https://app.example' + url, init));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    replies.push(await response.clone().json());
    return response;
  });
  const first = await fetchFilesFromScript();
  assert.equal(getPendingUploads()[0].complete, false);
  cursor = 'fresh/+';
  assert.equal(await fetchFilesFromScript(), first);
  assert.equal(authorized, 4);
  assert.equal(replies[2].unchanged, true);
  assert.equal(replies[2].files, undefined);
  assert.equal(replies[3].unchanged, true);
  size = '512';
  await fetchFilesFromScript();
  assert.equal(getPendingUploads()[0].complete, true);
  name = 'Renamed.jpg';
  assert.equal((await fetchFilesFromScript())[1].name, name);
  clearOperatorData();
  await fetchFilesFromScript();
  assert.equal(replies.at(-1).unchanged, undefined);
});

test('incomplete refresh never commits metadata or version markers', async t => {
  let round = 0;
  const v = 'a'.repeat(64);
  const original = {id:'original', name:'Aviso.txt', mimeType:'text/plain', date:photo.appProperties.uploadedAt};
  isolated(t, async (url, init) => {
    if (!round) return Response.json({version:v, files:[original]});
    if (url.includes('cursor')) return Response.json({files:[original]});
    assert.equal(init.headers['X-Univer-Page'], v);
    if (round === 1) return Response.json({version:'b'.repeat(64), files:[original], nextPageToken:'next'});
    return Response.json({unchanged:true, version:round===2?'c'.repeat(64):v});
  });
  const first = await fetchFilesFromScript();
  for (round=1;round<=2;round++) {
    await assert.rejects(fetchFilesFromScript());
    assert.equal(getCachedFiles()[0].id, original.id);
  }
  assert.equal(await fetchFilesFromScript(), first);
});

test('a response arriving after logout cannot repopulate the in-memory library', async t => {
  isolated(t, async () => {
    clearOperatorData();
    return Response.json({files: [{id:'late',name:'Late',date:photo.appProperties.uploadedAt,mimeType:'text/plain'}]});
  });
  await assert.rejects(fetchFilesFromScript());
  assert.deepEqual(getCachedFiles(), []);
});

test('day index preserves São Paulo dates and original file order', () => {
  const items = ['2026-01-01T01:00Z','2026-01-01T03:00Z','2026-01-01T02:59Z'].map(date=>({date:new Date(date)}));
  const {days,byDay}=indexLibraryDays(items);
  assert.deepEqual(days.map(d=>[d.key,d.count]),[['2026-01-01',1],['2025-12-31',2]]);
  assert.deepEqual(byDay.get('2025-12-31'),[items[0],items[2]]);
});
