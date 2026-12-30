import test from 'node:test';
import assert from 'node:assert/strict';
import {runUploadQueue,SMALL_UPLOAD_LIMIT} from '../services/uploadQueue.ts';
const file=(name,size=100)=>({name,size});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};

test('at most two small files can start while both slots are busy',async()=>{
 const files=[file('a'),file('b'),file('c')],started=[],gate=deferred();
 const done=runUploadQueue(files,async item=>{started.push(item.name);if(item!==files[2])await gate.promise;});
 await Promise.resolve();assert.deepEqual(started,['a','b']);gate.resolve();
 const result=await done;assert.deepEqual(started,['a','b','c']);assert.equal(result.completed.size,3);assert.equal(result.error,undefined);
});

test('a third small file starts when one slot opens, before the slow file completes', async () => {
  const files = [file('slow'),file('quick'),file('next'),file('large',SMALL_UPLOAD_LIMIT+1)];
  const events = [], slow = deferred();
  const done = runUploadQueue(files,async (item,index) => {
    assert.equal(item,files[index]);
    events.push(item.name);
    if (index === 0) await slow.promise;
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events,['slow','quick','next']);
  slow.resolve();
  assert.equal((await done).completed.size,4);
  assert.deepEqual(events,['slow','quick','next','large']);
});

test('large transfers never share the uplink, even when surrounded by small files',async()=>{
 const files=[file('photo'),file('video',SMALL_UPLOAD_LIMIT+1),file('doc'),file('audio')];
 let active=0,largeActive=false,maxActive=0;
 const result=await runUploadQueue(files,async item=>{
  if(item.size>SMALL_UPLOAD_LIMIT){assert.equal(active,0);largeActive=true;}else assert.equal(largeActive,false);
  active++;maxActive=Math.max(active,maxActive);await Promise.resolve();active--;if(item.size>SMALL_UPLOAD_LIMIT)largeActive=false;
 });
 assert.equal(maxActive,2);assert.equal(result.completed.size,4);
});

test('a failed upload does not block remaining small files',async()=>{
 const files=[file('failed'),file('success'),file('next')],started=[],gate=deferred(),error=new Error('Unavailable');
 const pending=runUploadQueue(files,async item=>{started.push(item.name);if(item===files[0])throw error;await gate.promise;});
 await Promise.resolve();gate.resolve();const result=await pending;
 assert.deepEqual(started,['failed','success','next']);assert.deepEqual([...result.completed],[files[1],files[2]]);assert.equal(result.error,error);
 const remaining=files.filter(item=>!result.completed.has(item));assert.deepEqual(remaining,[files[0]]);
});

test('pause stops the queue and retains only acknowledged completions',async()=>{
 const files=[file('a'),file('b'),file('c')],controller=new AbortController(),started=[];
 const result=await runUploadQueue(files,async item=>{started.push(item.name);if(item===files[0])return;controller.abort();throw controller.signal.reason;},controller.signal);
 assert.deepEqual(started,['a','b']);assert.deepEqual([...result.completed],[files[0]]);
 const aborted=new AbortController();aborted.abort();let count=0;
 assert.equal((await runUploadQueue(files,async()=>count++,aborted.signal)).completed.size,0);assert.equal(count,0);
});

test('a rejected large video leaves only failed videos for retry',async()=>{
 const files=['first','second','third'].map(name=>file(name,400*1024*1024));
 const started=[];
 const result=await runUploadQueue(files,async item=>{
   started.push(item.name);
   if(item!==files[1])throw new Error('quota');
 });
 assert.deepEqual(started,['first','second','third']);
 assert.deepEqual([...result.completed],[files[1]]);
 assert.deepEqual(files.filter(item=>!result.completed.has(item)),[files[0],files[2]]);
});
