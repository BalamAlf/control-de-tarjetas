
import test from 'node:test';
import assert from 'node:assert/strict';
import {createFinanceManager} from '../supabase/functions/finances-manage/handler.mjs';
const base='https://example.invalid/functions/v1/finances-manage/v1';
const headers={Authorization:'Bearer ctf_manage_'+'a'.repeat(64),'Content-Type':'application/json','Idempotency-Key':'11111111-1111-4111-8111-111111111111'};
test('Finanzas API rechaza credenciales ajenas y cuerpos inválidos antes de escribir',async()=>{
 let calls=0;const handler=createFinanceManager(async()=>{calls++;return {status:200,revision:2};});
 const send=(body,extra={})=>handler(new Request(base+'/changes',{method:'POST',headers:{...headers,...extra},body}));
 assert.equal((await send('{}',{Authorization:'Bearer ctr_'+'a'.repeat(64)})).status,401);
 assert.equal((await send('{}',{'Idempotency-Key':'not-a-uuid'})).status,400);
 assert.equal((await send('{')).status,400);
 assert.equal((await send(JSON.stringify({action:'unknown'}))).status,400);
 assert.equal((await send('x'.repeat(17000))).status,413);
 assert.equal(calls,0);
 assert.equal((await send(JSON.stringify({action:'set_debit',expectedRevision:1,account:{id:'test'}}))).status,200);
 assert.equal(calls,1);
});
test('Finanzas API devuelve conflictos y límite de peticiones de forma explícita',async()=>{
 const req=()=>new Request(base+'/state',{headers});
 const conflict=createFinanceManager(async()=>({status:409,code:'revision_conflict'}));
 assert.equal((await conflict(req())).status,409);
 const limited=createFinanceManager(async()=>({status:429,code:'rate_limited',retryAfter:23}));
 const response=await limited(req());assert.equal(response.status,429);assert.equal(response.headers.get('Retry-After'),'23');
});



test('Documentación pública y preflight describen el registro de ahorro sin leer datos privados',async()=>{
 let calls=0;const handler=createFinanceManager(async()=>{calls++;return {status:200};});
 for(const path of ['', '/', '/docs','/openapi.json']){
  const response=await handler(new Request(base+path));
  assert.equal(response.status,200);
  const json=await response.json();
  if(path==='/openapi.json')assert.equal(json.paths['/changes'].post.requestBody.content['application/json'].example.entry.category,'savings_deposit');
 }
 const response=await handler(new Request(base+'/changes',{method:'OPTIONS',headers:{Origin:'https://example.invalid','Access-Control-Request-Method':'POST'}}));
 assert.equal(response.status,204);
 assert.match(response.headers.get('Access-Control-Allow-Headers'),/Idempotency-Key/);
 assert.equal(calls,0);
});
test('La ruta de escritura transmite el depósito de ahorro y la intención sin cambiar importes',async()=>{
 let sent;
 const handler=createFinanceManager(async params=>{sent=params;return {status:200,revision:8,id:'saving-example'};});
 const entry={id:'saving-example',type:'expense',description:'Ahorro',amountCents:50000,date:'2026-12-14',status:'confirmed',scope:'personal',category:'savings_deposit',shareBps:10000,contributor:'alonso',method:'transfer',deleted:false};
 const result=await handler(new Request(base+'/changes',{method:'POST',headers,body:JSON.stringify({action:'upsert_entry',expectedRevision:7,entry})}));
 assert.equal(result.status,200);assert.equal(sent.action,'upsert_entry');assert.deepEqual(sent.body,{expectedRevision:7,entry});
 assert.equal(sent.intent,headers['Idempotency-Key']);
});

