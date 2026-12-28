import assert from 'node:assert/strict';
import {makeLinkHandler} from './link_handler.mjs';
const requestId='40000000-0000-4000-8000-000000000001',event='40000000-0000-4000-8000-000000000002',actor='40000000-0000-4000-8000-000000000003',contract='40000000-0000-4000-8000-000000000004',provider='fake-id',origin='https://example.invalid';
let calls=[],permitted=true,visible=true,revision=1,deal=event,returned=provider,providerHttp=200,writeHttp=200,stage='Fechado';
const mock=async(url,o)=>{calls.push({url,method:o.method||'GET'});
 if(url.includes('/auth/v1/user')){assert.equal(o.headers.Authorization,'Bearer fake.jwt.token');return Response.json({id:actor});}
 if(url.includes('/rpc/ep_can_request_contract_link'))return Response.json(permitted);
 if(url.includes('/ep_contract_link_requests?'))return Response.json(visible?[{id:requestId,record_id:event,record_revision:1,provider_id:provider,state:'pending_review'}]:[]);
 if(url.includes('/ep_records?'))return Response.json([{id:event,revision,kind:'funil',stage}]);
 if(url.startsWith('https://web.docsales.com')){assert.equal(o.method,'GET');assert.equal(o.headers.Authorization,'Bearer fake-provider');if(providerHttp!==200)return Response.json({}, {status:providerHttp});return Response.json({esign_document:{id:returned,deal_id:deal,status:'approved',approval:{pdf_url:'https://example.invalid/secret'}}});}
 if(url.includes('/rpc/ep_verify_contract_link')){assert.equal(o.headers.Authorization,'Bearer fake-service');assert.deepEqual(JSON.parse(o.body),{p_request:requestId,p_actor:actor,p_provider_id:provider,p_deal_id:event,p_state:'signed'});return Response.json(contract,{status:writeHttp});}
 throw Error('unexpected endpoint');
};
const handler=makeLinkHandler({apiKey:'fake-public',serviceKey:'fake-service',providerToken:'fake-provider',allowedOrigins:[origin],fetcher:mock});
const req=(body={requestId},auth=true,o=origin)=>new Request('https://example.invalid/function',{method:'POST',headers:{origin:o,...(auth?{Authorization:'Bearer fake.jwt.token'}:{}),'Content-Type':'application/json'},body:JSON.stringify(body)});
const check=async(code,request=req())=>{calls=[];const r=await handler(request);assert.equal(r.status,code);assert.match(r.headers.get('Cache-Control'),/no-store/);const body=await r.json();assert(!JSON.stringify(body).includes('secret'));return body;};
await check(401,req({requestId},false));assert.equal(calls.length,0);
await check(403,req({requestId},true,'https://evil.invalid'));assert.equal(calls.length,0);
await check(400,req({requestId,provider_id:provider}));assert.equal(calls.length,0);
permitted=false;await check(403);assert.equal(calls.length,2);permitted=true;
visible=false;await check(404);assert.equal(calls.length,3);visible=true;
revision=2;await check(409);assert.equal(calls.length,4);revision=1;
stage='Lead';await check(409);assert.equal(calls.length,4);stage='Fechado';
deal=undefined;await check(409);assert.equal(calls.length,5);
deal='other-event';await check(409);assert.equal(calls.length,5);deal=event;
returned='other-id';await check(409);assert.equal(calls.length,5);returned=provider;
providerHttp=404;await check(409);assert.equal(calls.length,5);providerHttp=200;
writeHttp=409;await check(409);assert.equal(calls.length,6);writeHttp=200;
assert.deepEqual(await check(200),{state:'verified'});assert.equal(calls.length,6);assert.equal(calls.filter(x=>x.url.startsWith('https://web.docsales.com')).length,1);assert(!calls.some(x=>x.url.includes('/storage/v1/')||x.url.includes('/files/')));
console.log('PASS: origem, autenticação, autorização, ID interno, revisão, estágio, referência ausente/divergente, ID errado, 404, conflito de gravação, vínculo verificado; sem PDF ou escrita no DocSales.');