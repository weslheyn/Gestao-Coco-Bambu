// Read-only DocGen registration catalog, homologation only.
// No contracts, customers, signers, PDF, or external writes.
const PROVIDER='https://web.docsales.com/api/v1/registration-data';
const BASE='https://pbbbgjauvgnnduvnoafn.supabase.co';
const MAX=2*1024*1024;
const OBJECT=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=v=>OBJECT(v)?Object.keys(v).filter(k=>/^[a-zA-Z][a-zA-Z0-9_-]{0,60}$/.test(k)).slice(0,50):[];
const aliases={
 models:['proposal_templates','document_templates','proposal_models','document_models','templates','models'],
 products:['products','services','products_services','products_and_services'],
 fields:['custom_fields','additional_fields','proposal_custom_fields','document_custom_fields'],
 payment:['payment_methods','payment_conditions'],
 signers:['signer_roles','signature_roles','signature_types']
};
function cleanId(v){return typeof v==='number'&&Number.isSafeInteger(v)?String(v):typeof v==='string'&&/^[-a-zA-Z0-9_]{1,120}$/.test(v)?v:null;}
function cleanName(v){return typeof v==='string'&&v.trim()&&v.length<=160&&!/[\u0000-\u001f\u007f<>@]/.test(v)?v.trim():null;}
export function summarizeCatalog(raw){
 if(!OBJECT(raw))throw Error('Formato de cadastro não reconhecido.');
 const wrappers=[raw,...['registration_data','data'].map(k=>raw[k]).filter(OBJECT)];
 const schema=wrappers.flatMap(w=>keys(w).map(k=>({key:k,type:Array.isArray(w[k])?'array':OBJECT(w[k])?'object':typeof w[k],...(Array.isArray(w[k])?{count:w[k].length,fields:keys(w[k].find(OBJECT))}:{})}))).slice(0,100);
 const categories={};
 for(const [category,names] of Object.entries(aliases)){
  const arrays=wrappers.flatMap(w=>names.filter(k=>Array.isArray(w[k])).map(k=>({key:k,values:w[k]})));
  // No raw values, customer data, staff list, contacts or contract contents.
  const result=[]; const seen=new Set();
  for(const {values} of arrays)for(const row of values.slice(0,500)){
   if(!OBJECT(row))continue;const id=cleanId(row.id),name=cleanName(row.name??row.title??row.label);
   if(!id||!name||seen.has(id))continue;seen.add(id);result.push({id,name});if(result.length>=100)break;
  }
  categories[category]={recognized:arrays.length>0,count:arrays.reduce((n,a)=>n+a.values.length,0),items:result.slice(0,100)};
 }
 return {schema,categories,requiresMapping:true};
}
async function jsonLimited(res){
 if(!res.ok||!/^application\/(?:[\w.+-]+\+)?json(?:;|$)/i.test(res.headers.get('content-type')||''))throw Error('Resposta de cadastro inválida');
 const length=Number(res.headers.get('content-length')||0);if(length>MAX||!res.body)throw Error('Resposta muito grande');
 const reader=res.body.getReader(),chunks=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>MAX)throw Error('Resposta muito grande');chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(n);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return JSON.parse(new TextDecoder().decode(bytes));
}
export function makeCatalogHandler({apiKey,providerToken,allowedOrigins=[],fetcher=fetch}){
 return async req=>{
  const origin=req.headers.get('origin'),headers={'Cache-Control':'no-store, private','Content-Type':'application/json','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Origin'};
  if(origin&&allowedOrigins.includes(origin))Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'});
  const json=(status,body)=>new Response(JSON.stringify(body),{status,headers});
  if(origin&&!allowedOrigins.includes(origin))return json(403,{error:'Origem não autorizada.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return json(405,{error:'Método não permitido.'});
  const auth=req.headers.get('authorization');
  if(!auth||!/^Bearer [A-Za-z0-9._-]+$/.test(auth)||!apiKey)return json(401,{error:'Autenticação necessária.'});
  const opts={redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)},h={apikey:apiKey,Authorization:auth,Accept:'application/json'};
  try{
   const raw=await req.text();if(raw.length>32||raw.trim()!=='{}')return json(400,{error:'A consulta não aceita parâmetros.'});
   const user=await fetcher(BASE+'/auth/v1/user',{...opts,headers:h});
   if(!user.ok)return json(401,{error:'Sessão inválida.'});
   const actor=(await user.json())?.id;
   if(typeof actor!=='string'||!/^[-a-f0-9]{36}$/i.test(actor))return json(401,{error:'Sessão inválida.'});
   const perm=await fetcher(BASE+'/rest/v1/rpc/ep_can_request_contract_link',{...opts,method:'POST',headers:{...h,'Content-Type':'application/json'},body:'{}'});
   if(!perm.ok||await perm.json()!==true)return json(403,{error:'Somente gerência geral autorizada.'});
   if(typeof providerToken!=='string'||!providerToken.trim()||/[\r\n]/.test(providerToken))return json(200,{state:'credential_missing'});
   let response;
   try{response=await fetcher(PROVIDER,{...opts,method:'GET',headers:{Authorization:'Bearer '+providerToken,Accept:'application/json'}});}
   catch{return json(200,{state:'unavailable'});}
   if(response.status===401||response.status===403){await response.body?.cancel();return json(200,{state:'provider_denied'});}
   if(response.status===404){await response.body?.cancel();return json(200,{state:'endpoint_unavailable'});}
   if(response.status===429){await response.body?.cancel();return json(200,{state:'rate_limited'});}
   if(!response.ok){await response.body?.cancel();return json(200,{state:'unavailable'});}
   try{
    const result=summarizeCatalog(await jsonLimited(response));
    const categories=Object.fromEntries(Object.entries(result.categories).map(([key,value])=>[key,{recognized:value.recognized,count:value.count}]));
    if(!Object.values(categories).some(c=>c.recognized))return json(200,{state:'schema_unrecognized'});
    return json(200,{state:'catalog_read',categories,requiresMapping:true});
   }
   catch{return json(200,{state:'schema_unrecognized'});}
  }catch{return json(502,{error:'Não foi possível verificar o catálogo com segurança.'});}
 };
}
