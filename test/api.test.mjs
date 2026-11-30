import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import http from 'node:http';

test('dos sesiones comparten recuerdos, respetan roles y separan las pruebas',async()=>{
  const data=await mkdtemp(join(tmpdir(),'en-calendar-test-'));
  const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'0',DATA_DIR:data},stdio:['ignore','pipe','pipe']});
  try {
    const output=await new Promise((resolve,reject)=>{child.stdout.once('data',chunk=>resolve(chunk.toString()));child.once('error',reject);setTimeout(()=>reject(new Error('El servidor no arrancó')),10000).unref();});
    const port=output.match(/:(\d+)/)?.[1];assert.ok(port && port!=='0','El servidor informa su puerto real');
    const base='http://localhost:'+port;
    async function request(path,method='GET',body,cookie){const response=await fetch(base+'/api/'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
    assert.equal((await request('state')).status,401);
    assert.equal((await request('setup','POST',{users:[{name:'E',password:'testing-password-e'},{name:'N',password:'testing-password-n'}]})).status,200);
    assert.equal((await request('setup','POST',{})).status,409);
    assert.equal((await request('login','POST',{id:0,password:'incorrect'})).status,401);
    const a=(await request('login','POST',{id:0,password:'testing-password-e'})).cookie;
    const b=(await request('login','POST',{id:1,password:'testing-password-n'})).cookie;
    let r=await request('days/1?preview=1','GET',undefined,a);assert.equal(r.status,200);
    const ids=r.data.missions.map(m=>m.id);
    assert.deepEqual((await request('days/1?preview=1','GET',undefined,b)).data.missions.map(m=>m.id),ids);
    assert.equal((await request('days/1?preview=1','PATCH',{done:ids},a)).status,403);
    const pending = http.request(base+'/api/days/1?preview=1', {
      method:'PATCH', headers:{Cookie:a,'Content-Type':'application/json'}
    });
    const responsePromise = once(pending,'response');
    try {
      await new Promise(resolve => pending.write('{"message":', resolve));
      assert.equal((await request('days/1?preview=1','PATCH',{done:ids},b)).status,200);
      pending.end('"Nuestro primer diciembre"}');
      const [response] = await responsePromise;
      response.resume();
      assert.equal(response.statusCode,200);
    } finally { pending.destroy(); }
    const settings = (await request('state?preview=1','GET',undefined,a)).data.settings;
    assert.equal((await request('settings?preview=1','PUT',{...settings,first:1},a)).status,409);
    assert.equal((await request('days/2?preview=1','GET',undefined,a)).data.giver,1);
    assert.equal((await request('settings','PUT',{...settings,first:1},a)).status,200);
    assert.equal((await request('days/3?preview=1','GET',undefined,a)).data.giver,0);
    assert.equal((await request('days/1?preview=1','PATCH',{message:'No me toca'},b)).status,403);
    // Un JPEG mínimo para comprobar almacenamiento y autenticación de archivos.
    const photo={photo:'data:image/jpeg;base64,'+Buffer.from([255,216,255,217]).toString('base64')};
    assert.equal((await request('days/1?preview=1','PATCH',photo,b)).status,403);
    const uploaded=await request('days/1?preview=1','PATCH',photo,a);
    assert.equal(uploaded.status,200);
    assert.equal((await request('photos/'+uploaded.data.photo)).status,401);
    assert.equal((await fetch(base+'/api/photos/'+uploaded.data.photo,{headers:{Cookie:b}})).status,200);
    r=await request('state?preview=1','GET',undefined,b);
    const firstDay = r.data.records.find(record => record.day === 1);
    assert.equal(firstDay.message,'Nuestro primer diciembre');
    assert.deepEqual(firstDay.done,ids);
    r=await request('state','GET',undefined,a);assert.equal(r.data.records.length,0);
    assert.equal((await request('days/25?preview=1','GET',undefined,a)).status,403);
    if(r.data.today<24)assert.equal((await request('days/'+(r.data.today+1),'GET',undefined,a)).status,403);
    assert.equal((await request('logout','POST',{},a)).status,200);
    assert.equal((await request('state','GET',undefined,a)).status,401);
    assert.equal((await fetch(base+'/')).status,200);
  }finally{child.kill();await once(child,'exit');await rm(data,{recursive:true,force:true});}
});
