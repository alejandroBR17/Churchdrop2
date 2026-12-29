import test from 'node:test';
import assert from 'node:assert/strict';
import {deploymentEnvironment} from '../server/deployment.mjs';
import {createAccessHandler} from '../server/access.mjs';
import {createMediaHandler} from '../server/mediaApi.mjs';

const fixture = name => ({
  UNIVER_DRIVE_ENABLED: 'true',
  UNIVER_DRIVE_SERVER_SECRET: name.repeat(40),
  UNIVER_DRIVE_SCRIPT_URL: 'https://script.google.com/macros/s/' + name + '/exec',
  UNIVER_ACCESS_CODE_HASH: 'scrypt:' + name.repeat(32) + ':' + name.repeat(128),
});
const live = fixture('a');
const demo = fixture('b');
const scoped = Object.fromEntries(Object.entries(demo).map(([key,value]) => ['TEST_' + key,value]));

test('production selects only its four settings', () => {
  assert.deepEqual(deploymentEnvironment({...live, ...scoped, VERCEL_ENV:'production'}), live);
});

test('preview and local development never inherit a missing test key', () => {
  for (const target of ['preview','development']) {
    const env = {...live,...scoped,VERCEL_ENV:target};
    assert.deepEqual(deploymentEnvironment(env),demo);
    for (const key of Object.keys(scoped)) {
      assert.equal(deploymentEnvironment({...env,[key]:undefined}).isolated,true);
    }
  }
});

test('matching production credentials or endpoint disable preview', () => {
  for (const key of Object.keys(live).slice(1)) {
    assert.equal(deploymentEnvironment({...live,...scoped,VERCEL_ENV:'preview',
      ['TEST_' + key]:live[key]}).isolated,true);
  }
});

test('unknown and inconsistent deployments fail closed', () => {
  for (const extra of [{},{VERCEL_ENV:'other'},{VERCEL_ENV:'production',VERCEL_TARGET_ENV:'staging'}]) {
    assert.equal(deploymentEnvironment({...live,...scoped,...extra}).isolated,true);
  }
});

test('isolated session never accepts login, issues cookies or contacts Drive', async () => {
  let calls = 0;
  const environment = deploymentEnvironment({...live,VERCEL_ENV:'preview'});
  const options = {environment, drive: async () => {calls++}};
  for (const method of ['GET','POST','DELETE']) {
    const response = await createAccessHandler(options)(new Request('https://demo.example/api/session',{method}));
    assert.deepEqual(await response.json(),{enabled:false,authenticated:false,isolated:true});
    assert.equal(response.headers.has('set-cookie'),false);
    assert.match(response.headers.get('cache-control'),/no-store/);
  }
  for (const method of ['GET','POST']) {
    const response = await createMediaHandler(options)(new Request('https://demo.example/api/media',{method}));
    assert.equal(response.status,503);
  }
  assert.equal(calls,0);
});

test('deployed API entry points use the isolation rule', async t => {
  const saved = process.env;
  process.env = {...live,VERCEL_ENV:'preview'};
  t.after(()=>{process.env=saved});
  const session = await import('../api/session.mjs');
  const media = await import('../api/media.mjs');
  assert.equal((await (await session.GET(new Request('https://demo.example/api/session'))).json()).isolated,true);
  assert.equal((await media.GET(new Request('https://demo.example/api/media'))).status,503);
});
