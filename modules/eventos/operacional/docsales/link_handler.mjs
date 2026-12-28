// Isolated homologation: provider GET only, no PDF, no sending or external writes.
import {classifyStatus} from './adapter.mjs';
const BASE='https://pbbbgjauvgnnduvnoafn.supabase.co',DOC='https://web.docsales.com/api/v1/esign/documents/';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,ID=/^[-a-zA-Z0-9_]{1,120}$/;
const STAGES=['Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado'];
export function makeLinkHandler({apiKey,serviceKey,providerToken,allowedOrigins=[],fetcher=fetch}){
 return async req=>{
 const origin=req.headers.get('origin'),headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Origin'};
 if(origin&&allowedOrigins.includes(origin))Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'});
 const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...headers,'Content-Type':'application/json'}});
 if(origin&&!allowedOrigins.includes(origin))return json(403,{error:'Origem não autorizada.'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return json(405,{error:'Método não permitido.'});
 const auth=req.headers.get('authorization');
 if(!auth||!/^Bearer [A-Za-z0-9._-]+$/.test(auth)||!apiKey)return json(401,{error:'Autenticação necessária.'});
 try{
 const raw=await req.text();if(raw.length>512)return json(400,{error:'Requisição inválida.'});
 let b;try{b=JSON.parse(raw);}catch{return json(400,{error:'Requisição inválida.'});}
 if(!b||Object.keys(b).length!==1||typeof b.requestId!=='string'||!UUID.test(b.requestId))return json(400,{error:'Requisição inválida.'});
 const opts={redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)},h={apikey:apiKey,Authorization:auth,Accept:'application/json'};
 const user=await fetcher(BASE+'/auth/v1/user',{...opts,headers:h});
 if(!user.ok)return json(401,{error:'Sessão inválida.'});
 const actor=(await user.json())?.id;
 if(typeof actor!=='string'||!UUID.test(actor))return json(401,{error:'Sessão inválida.'});
 const perm=await fetcher(BASE+'/rest/v1/rpc/ep_can_request_contract_link',{...opts,method:'POST',headers:{...h,'Content-Type':'application/json'},body:'{}'});
 if(!perm.ok||await perm.json()!==true)return json(403,{error:'Somente gerência geral autorizada.'});
 const q=new URLSearchParams({select:'id,record_id,record_revision,provider_id,state,contract_id',id:'eq.'+b.requestId,limit:'2'});
 const qr=await fetcher(BASE+'/rest/v1/ep_contract_link_requests?'+q,{...opts,headers:h});
 if(!qr.ok)return json(403,{error:'Solicitação não autorizada.'});
 const rows=await qr.json();if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==b.requestId)return json(404,{error:'Solicitação não encontrada.'});
 const r=rows[0];
 if(r.state==='verified'&&UUID.test(r.contract_id||''))return json(200,{state:'verified'});
 if(r.state!=='pending_review'||!UUID.test(r.record_id||'')||!ID.test(r.provider_id||''))return json(409,{error:'Solicitação inválida.'});
 const eq=new URLSearchParams({select:'id,revision,kind,stage',id:'eq.'+r.record_id,limit:'2'});
 const er=await fetcher(BASE+'/rest/v1/ep_records?'+eq,{...opts,headers:h});
 if(!er.ok)return json(403,{error:'Evento não autorizado.'});
 const events=await er.json(),e=events?.[0];
 if(!Array.isArray(events)||events.length!==1||e.id!==r.record_id||e.kind!=='funil'||String(e.revision)!==String(r.record_revision)||!STAGES.includes(e.stage))return json(409,{error:'Evento alterado. Solicite nova conferência.'});
 if(!serviceKey||!providerToken)return json(503,{error:'Integração de conferência não configurada.'});
 const pr=await fetcher(DOC+encodeURIComponent(r.provider_id),{...opts,method:'GET',headers:{Authorization:'Bearer '+providerToken,Accept:'application/json'}});
 if(pr.status===404){await pr.body?.cancel();return json(409,{error:'Documento não localizado. Aguardando revisão.'});}
 if(!pr.ok)return json(502,{error:'Não foi possível consultar o DocSales.'});
 const data=await pr.json(),doc=data.esign_document??data;
 // Explicit exact match only. Do not infer from name, e-mail, dates, code or PDF content.
 if(String(doc?.id)!==r.provider_id||typeof doc?.deal_id!=='string'||doc.deal_id!==r.record_id)return json(409,{error:'Referência do evento ausente ou divergente no DocSales. Nenhum vínculo realizado.'});
 const state=classifyStatus(doc.status);
 // Service credential never goes to provider or client. SQL rechecks actor, event revision and uniqueness atomically.
 const wr=await fetcher(BASE+'/rest/v1/rpc/ep_verify_contract_link',{...opts,method:'POST',headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_request:r.id,p_actor:actor,p_provider_id:r.provider_id,p_deal_id:doc.deal_id,p_state:state})});
 if(!wr.ok)return json(409,{error:'Vínculo não confirmado. Confira revisão e duplicidade.'});
 const contract=await wr.json();if(typeof contract!=='string'||!UUID.test(contract))return json(502,{error:'Confirmação do vínculo indisponível.'});
 return json(200,{state:'verified'});
 }catch{return json(502,{error:'Não foi possível conferir o vínculo com segurança.'});}
 };
}
