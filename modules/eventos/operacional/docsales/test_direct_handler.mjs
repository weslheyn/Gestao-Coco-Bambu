import assert from 'node:assert/strict';
import {makeHandler} from './direct_handler.mjs';
const contract='10000000-0000-4000-8000-000000000001',event='10000000-0000-4000-8000-000000000002';
const origin='https://example.invalid',docId='12345',pdf=new TextEncoder().encode('%PDF-1.4\nTEST\n%%EOF');
let calls=[],visibility=true,valid=true,providerState='approved',storage='available',fileUrl='https://web.docsales.com/files/fake.pdf?token=fictitious',returnedId=12345,providerHttp=200;
const mock=async(url,opts)=>{
 calls.push([url,opts.method||'GET']);
 if(url.includes('/auth/v1/user'))return Response.json(valid?{id:'fictional-user'}:{},{status:valid?200:401});
 if(url.includes('/rest/v1/ep_contracts')){assert.equal(opts.headers.Authorization,'Bearer fake.jwt.token');return Response.json(visibility?[{id:contract,record_id:event,provider_id:docId}]:[]);}
 if(url.includes('/api/v1/esign/documents/')){assert.equal(opts.headers.Authorization,'Bearer fake-provider');if(providerHttp!==200)return Response.json({error:'fictitious provider response'},{status:providerHttp});return Response.json({id:returnedId,status:providerState,approval:{pdf_url:fileUrl,storage:{status:storage}}});}
 if(url===fileUrl){assert.equal(opts.headers,undefined);return new Response(pdf,{headers:{'Content-Type':'application/pdf'}});}
 throw Error('unexpected endpoint');
};
const handler=makeHandler({apiKey:'fake-public',providerToken:'fake-provider',allowedOrigins:[origin],fetcher:mock});
const req=(action='download',auth=true,body={},o=origin)=>new Request('https://example.invalid/function',{method:'POST',headers:{origin:o,...(auth?{Authorization:'Bearer fake.jwt.token'}:{}),'Content-Type':'application/json'},body:JSON.stringify({contractId:contract,eventId:event,action,...body})});
const check=async(code,request)=>{calls=[];const r=await handler(request);assert.equal(r.status,code);assert.match(r.headers.get('Cache-Control'),/no-store/);return r;};
await check(401,req('download',false));assert.equal(calls.length,0);
await check(403,req('download',true,{},'https://evil.invalid'));assert.equal(calls.length,0);
valid=false;await check(401,req());assert.equal(calls.length,1);valid=true;
visibility=false;await check(404,req());assert.equal(calls.length,2);visibility=true;
await check(400,req('download',true,{provider_id:'anything'}));assert.equal(calls.length,1);
let r=await check(200,req('status'));assert.deepEqual(await r.json(),{state:'signed',available:true});assert.equal(calls.length,3);
r=await check(200,req());assert.deepEqual(new Uint8Array(await r.arrayBuffer()),pdf);assert.equal(calls.length,4);assert(calls.every(x=>x[1]==='GET'));assert(!calls.some(x=>x[0].includes('/storage/v1/')));
providerState='read';await check(409,req());assert.equal(calls.length,3);providerState='approved';
storage='archived';await check(409,req());assert.equal(calls.length,3);storage='available';
returnedId=9;await check(502,req());assert.equal(calls.length,3);returnedId=12345;
providerHttp=404;r=await check(409,req('status'));assert.match((await r.json()).error,/não foi localizado/);assert.equal(calls.length,3);
await check(409,req());assert.equal(calls.length,3);
providerHttp=401;r=await check(502,req());assert(!JSON.stringify(await r.json()).includes('fictitious provider response'));assert.equal(calls.length,3);providerHttp=200;
fileUrl='https://evil.invalid/files/fake.pdf';await check(502,req());assert.equal(calls.length,3);
const disabled=makeHandler({apiKey:'fake-public',allowedOrigins:[origin],fetcher:mock});
calls=[];assert.equal((await disabled(req())).status,503);assert.equal(calls.length,2);
console.log('PASS: autenticação, origem, RLS, ID interno, status, download em memória, arquivo arquivado, identidade do provedor, SSRF, ausência de token e zero gravações.');
