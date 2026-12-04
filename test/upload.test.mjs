import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('la subida espera al refresco de foco y no se descarta', async () => {
  const source = await readFile('public/app.js', 'utf8');
  const guard = source.slice(source.indexOf('async function guard('), source.indexOf('async function start()'));
  const context = vm.createContext({setTimeout, document:{body:{classList:{add(){},remove(){}}}}, toast:assert.fail});
  vm.runInContext('let busy=false;'+guard, context);
  let finishRefresh;
  context.refresh = () => new Promise(resolve => {finishRefresh=resolve;});
  let uploads=0;
  context.upload = async () => {uploads++;};
  const refreshing=vm.runInContext('guard(refresh)',context);
  const uploading=vm.runInContext('guard(upload,true)',context);
  assert.equal(uploads,0);
  finishRefresh();
  await Promise.all([refreshing,uploading]);
  assert.equal(uploads,1);
  assert.match(source, /if \(photoInput\)[^\n]+},true\)/);
});
