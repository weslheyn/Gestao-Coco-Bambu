// Server-side only. No real send operation is exposed by this adapter.
// Official reference: https://web.docsales.com/api-docs/index.html
const BASE='https://web.docsales.com/api/v1';
const ORIGIN='https://web.docsales.com';
const MAX=10*1024*1024;
const email=v=>typeof v==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)&&v.length<=254;
const statuses={active:'draft',sent:'pending',read:'pending',approved:'signed',rejected:'error',cancelled:'cancelled',expired:'error',error:'error'};
function requireDocId(id){if(typeof id!=='string'||!/^[-a-zA-Z0-9_]{1,120}$/.test(id))throw Error('Identificador inválido');return id;}
function toBase64(bytes){let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(str);}
function checkPdf(bytes){if(!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>MAX||new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw Error('PDF inválido ou excede 10 MB');}
export function prepareRequest({pdf,description,signers,operatorEmail,eventKey,expirationDate}){
 checkPdf(pdf);
 if(!email(operatorEmail)||typeof description!=='string'||!description.trim()||description.length>200||!requireDocId(eventKey))throw Error('Dados incompletos');
 if(!Array.isArray(signers)||!signers.length||signers.length>10)throw Error('Informe os signatários');
 const normalized=signers.map((s,i)=>{
  if(!s||typeof s.name!=='string'||!s.name.trim()||s.name.length>160||!email(s.email))throw Error('Nome/e-mail de signatário inválido');
  return {role:'part',name:s.name.trim(),email:s.email.trim(),signing_order:i+1,delivery_method:{email:true,whatsapp:false}};
 });
 const document={pdf:toBase64(pdf),description:description.trim(),language:'pt-BR',legislation:'bra',signing_order:true,signature_method:'signature_upload',signers:normalized,deal_id:eventKey};
 if(expirationDate!==undefined){if(typeof expirationDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(expirationDate)||!Number.isFinite(Date.parse(expirationDate))||new Date(expirationDate).toISOString().slice(0,10)!==expirationDate)throw Error('Data de expiração inválida');document.expiration_date=expirationDate;}
 return {url:BASE+'/esign/documents?user_email='+encodeURIComponent(operatorEmail),method:'POST',body:{esign_document:document}};
 // Prepared only: caller must not send until plan, template, signatures, credentials and explicit approval verified.
}
export function classifyStatus(providerStatus){if(!Object.hasOwn(statuses,providerStatus))throw Error('Estado DocSales desconhecido');return statuses[providerStatus];}
export class DocSalesNotFoundError extends Error { constructor(){super('Documento não localizado no DocSales');this.name='DocSalesNotFoundError';} }
export async function getStatus({id,token,fetcher=fetch}){
 requireDocId(id);
 if(typeof token!=='string'||!token.trim()||/[\r\n]/.test(token))throw Error('Token não configurado');
 const r=await fetcher(BASE+'/esign/documents/'+encodeURIComponent(id),{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(r.status===404){await r.body?.cancel();throw new DocSalesNotFoundError();}
 if(!r.ok)throw Error('Consulta DocSales falhou: '+r.status);
 const body=await r.json();
 // Provider response schema must be confirmed against a genuine account; fail closed.
 const doc=body.esign_document??body;
 if(String(doc?.id)!==id)throw Error('Documento retornado não corresponde ao vínculo');
 const state=classifyStatus(doc.status);
 const storage=doc.approval?.storage;
 const available=state==='signed'&&(!storage||storage.status==='available')&&(!storage?.available_until||Date.parse(storage.available_until)>Date.now());
 return {id,state,available:available&&typeof doc.approval?.pdf_url==='string',approvalUrl:available&&typeof doc.approval?.pdf_url==='string'?doc.approval.pdf_url:null};
}
export async function readSignedPdf({status,fetcher=fetch}){
 if(status?.state!=='signed'||!status.approvalUrl)throw Error('Assinatura final não confirmada');
 const u=new URL(status.approvalUrl);
 if(u.origin!==ORIGIN||u.username||u.password||!u.pathname.startsWith('/files/'))throw Error('URL de PDF não autorizada');
 const r=await fetcher(u.href,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!r.ok||!/^application\/pdf(?:;|$)/i.test(r.headers.get('content-type')||''))throw Error('Resposta não é PDF');
 const declared=Number(r.headers.get('content-length')||0);
 if(declared>MAX||!r.body)throw Error('PDF excede o limite');
 const reader=r.body.getReader();const parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX)throw Error('PDF excede o limite');parts.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
 checkPdf(bytes);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 return {bytes,sha256:hash};
}
