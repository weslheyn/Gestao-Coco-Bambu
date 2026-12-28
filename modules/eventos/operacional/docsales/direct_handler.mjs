// Read-only bridge. Never writes a PDF, URL, provider token or signing link.
import {getStatus,readSignedPdf,DocSalesNotFoundError} from './adapter.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE='https://pbbbgjauvgnnduvnoafn.supabase.co';
export function makeHandler({apiKey,providerToken,allowedOrigins=[],fetcher=fetch}){
 return async function handle(req){
  const origin=req.headers.get('origin');
  const cors={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Origin'};
  if(origin&&allowedOrigins.includes(origin))Object.assign(cors,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'});
  const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
  if(origin&&!allowedOrigins.includes(origin))return json(403,{error:'Origem não autorizada.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST')return json(405,{error:'Método não permitido.'});
  const auth=req.headers.get('authorization');
  if(!auth||!/^Bearer [A-Za-z0-9._-]+$/.test(auth)||!apiKey)return json(401,{error:'Autenticação necessária.'});
  try{
   const h={apikey:apiKey,Authorization:auth,Accept:'application/json'};
   const opts={headers:h,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)};
   const user=await fetcher(BASE+'/auth/v1/user',opts);
   if(!user.ok||!(await user.json())?.id)return json(401,{error:'Sessão inválida.'});
   const raw=await req.text();
   if(raw.length>1024)return json(400,{error:'Requisição inválida.'});
   let body;try{body=JSON.parse(raw);}catch{return json(400,{error:'Requisição inválida.'});}
   if(!body||!UUID.test(body.contractId||'')||!UUID.test(body.eventId||'')||!['status','download'].includes(body.action)||Object.keys(body).some(k=>!['contractId','eventId','action'].includes(k)))return json(400,{error:'Requisição inválida.'});
   // RLS evaluates the actual user, not an administrative service role.
   const q=new URLSearchParams({select:'id,record_id,provider_id',id:'eq.'+body.contractId,record_id:'eq.'+body.eventId,limit:'2'});
   const rr=await fetcher(BASE+'/rest/v1/ep_contracts?'+q,opts);
   if(!rr.ok)return json(403,{error:'Acesso ao contrato não autorizado.'});
   const rows=await rr.json();
   if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==body.contractId||rows[0].record_id!==body.eventId)return json(404,{error:'Contrato não encontrado ou não autorizado.'});
   if(!rows[0].provider_id)return json(409,{error:'Contrato ainda não vinculado ao DocSales.'});
   if(!providerToken)return json(503,{error:'Integração DocSales ainda não habilitada.'});
   const status=await getStatus({id:rows[0].provider_id,token:providerToken,fetcher});
   if(body.action==='status')return json(200,{state:status.state,available:status.available});
   if(status.state!=='signed'||!status.available)return json(409,{error:'PDF final ainda indisponível no DocSales. Documento arquivado pode exigir restauração na plataforma.'});
   const {bytes}=await readSignedPdf({status,fetcher});
   // In-memory response only; no Storage API, file system, log or signed link exposure.
   return new Response(bytes,{status:200,headers:{...cors,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="contrato-assinado.pdf"'}});
  }catch(error){if(error instanceof DocSalesNotFoundError)return json(409,{error:'O documento vinculado não foi localizado no DocSales. Solicite à gerência a revisão do vínculo.'});return json(502,{error:'Não foi possível consultar o DocSales com segurança.'});}
 };
}
