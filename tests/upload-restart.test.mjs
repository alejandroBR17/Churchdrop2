import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadFileToScript, clearOperatorData} from '../services/churchService.ts';
import {uploadResumable, UploadSessionExpired} from '../services/resumableUpload.ts';

test('a logical 1 GiB video resumes halfway in bounded chunks without resending the first half', async () => {
  const size = 1024 ** 3;
  const chunk = 4 * 1024 ** 2;
  let confirmed = size / 2;
  let requests = 0;
  // Simulate offsets only. No 1 GiB allocation or network access.
  const video = {size, type: 'video/mp4', slice(start, end) {
    assert.equal(start, confirmed);
    assert.equal(end - start, chunk);
    return {size: end - start};
  }};
  const result = await uploadResumable('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=fixture', video, {
    resume: true,
    fetcher: async (_, request) => {
      requests++;
      if (requests === 1) {
        assert.equal(request.headers['Content-Range'], `bytes */${size}`);
        assert.equal(request.body, undefined);
      } else {
        confirmed += request.body.size;
      }
      return confirmed === size ? Response.json({id: 'video'})
        : new Response(null, {status: 308, headers: {Range: `bytes=0-${confirmed-1}`}});
    },
  });
  assert.equal(requests, 129);
  assert.equal(result.id, 'video');
});

for (const status of [404, 410]) {
  test(`expired upload (${status}) opens a fresh session only on a new user attempt`, async t => {
    const original = globalThis.fetch;
    clearOperatorData();
    t.after(() => {globalThis.fetch = original; clearOperatorData();});
    const file = new File(['example'], 'Notas.txt', {type:'text/plain'});
    const events = [];
    let sessions = 0;
    globalThis.fetch = async (url, init) => {
      if (init.method === 'PUT') {
        events.push('data');
        assert.equal(init.headers['Content-Range'], 'bytes 0-6/7');
        return url.endsWith('fixture1') ? new Response(null,{status}) : Response.json({id:'new-file'});
      }
      const input = JSON.parse(init.body);
      events.push(input.action);
      if (input.action === 'beginUpload') {
        assert.equal(input.shareByLink,true);
        return Response.json({sessionUrl:'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=fixture'+(++sessions)});
      }
      assert.equal(input.id,'new-file');
      return Response.json({file:{id:input.id,name:file.name,mimeType:file.type,date:'2026-11-13T15:00:00Z'}});
    };
    const send = () => uploadFileToScript(file,'Evento',undefined,{shareByLink:true});
    await assert.rejects(send(), UploadSessionExpired);
    assert.deepEqual(events,['beginUpload','data']);
    await assert.rejects(uploadFileToScript(file), /Confirme/);
    await send();
    assert.deepEqual(events,['beginUpload','data','beginUpload','data','publishUpload']);
  });
}
