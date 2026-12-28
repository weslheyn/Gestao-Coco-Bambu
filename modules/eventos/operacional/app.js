(function(root){
'use strict';
const STAGES=['Lead','Proposta enviada','Visita do espaço','Negociação 1','Negociação 2','Reunião de alinhamento','Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado'];
const RECOVERY=['Recuperação','Sem resposta','Cancelado','Perdido','Perdido/Cancelado','A revisar'];
const ROOMS=['Salão Vasto','Salão Barra','Salão Beira Mar','Varanda','Salão Barra + Beira Mar + Varanda','A definir'];
const TABS=['Dashboard','Funil','Calendário','Vendas','Recuperação','Clientes','Pacotes','Agenda','Relatórios'];
const money=v=>v===null||v===''||v===undefined?'Não informado':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const scopeLabel=v=>({barra:'Barra',recreio:'Recreio',pendente:'A classificar'}[v]||v);
const csvCell=v=>{let s=String(v??'');if(/^\s*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
const filterRows=(rows,f)=>rows.filter(r=>(!f.scope||r.scope===f.scope)&&(!f.start||(r.event_date&&r.event_date>=f.start))&&(!f.end||(r.event_date&&r.event_date<=f.end))&&(!f.search||[r.name,r.room,r.package,r.stage,r.legacy_status].some(v=>String(v||'').toLocaleLowerCase('pt-BR').includes(f.search.toLocaleLowerCase('pt-BR')))));
const PROBS=[.10,.25,.35,.45,.55,.65,.80,.90,.95,1,1];
const calc=rows=>{const f=rows.filter(r=>r.kind==='funil');const done=f.filter(r=>['Fechado','Realizado'].includes(r.stage));return {opportunities:f.length,closed:done.length,confirmedValue:done.reduce((s,r)=>s+(r.amount===null?0:Number(r.amount)||0),0),forecast:f.filter(r=>STAGES.indexOf(r.stage)>=0&&STAGES.indexOf(r.stage)<9).reduce((total,r)=>total+(Number(r.amount)||0)*PROBS[STAGES.indexOf(r.stage)],0),calendar:rows.filter(r=>r.kind==='calendario').length,clients:rows.filter(r=>r.kind==='cliente').length};};
const safeDraft=(kind,scope)=>({kind,scope,name:'',phone:'',email:'',event_date:'',event_time:'',room:'',shift:'',event_type:'',package:'',guests:'',amount:null,stage:kind==='funil'?'Lead':'',notes:''});
const editableFields=['name','phone','email','event_date','event_time','room','shift','event_type','package','guests','amount','stage','notes'];
const patchFor=r=>Object.fromEntries(editableFields.map(k=>[k,r[k]]));
if(typeof module!=='undefined'&&module.exports){module.exports={STAGES,RECOVERY,TABS,filterRows,calc,csvCell,patchFor,safeDraft};return;}
const $=id=>document.getElementById(id), config=root.EP_CONFIG;
let calendarMonth=new Date().toISOString().slice(0,7);
let token='', rows=[], links=[], contracts=[], drafts=[], tab='Dashboard', requestEpoch=0, expiry=0, scopes=[];
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e;};
const button=(label,fn,cls)=>{const e=el('button',label,cls);e.type='button';e.addEventListener('click',fn);return e;};
function notice(t){$('notice').textContent=t;}
function loginMsg(t){$('login-msg').textContent=t;}
function clear(){requestEpoch++;token='';expiry=0;rows=[];links=[];contracts=[];drafts=[];scopes=[];$('content').replaceChildren();$('detail-content').replaceChildren();if($('detail').open)$('detail').close();$('app').hidden=true;$('logout').hidden=true;$('login').hidden=false;}
async function req(path,{method='GET',body,auth=true,headers={}}={}){
 if(!path.startsWith('/')||path.startsWith('//'))throw Error('Caminho inválido');
 if(auth&&(!token||Date.now()>=expiry)){clear();throw Error('Sessão expirada. Entre novamente.');}
 const h={apikey:config.key,...headers};if(auth)h.Authorization='Bearer '+token;if(body!==undefined)h['Content-Type']='application/json';
 const res=await fetch(config.url+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
 if(!res.ok){if(res.status===401&&auth)clear();throw Error('Não foi possível concluir ('+res.status+'). Confira acesso ou tente novamente.');}
 const t=await res.text();return t?JSON.parse(t):null;
}
async function all(table,order='id'){let out=[];for(let from=0;;from+=250){const page=await req('/rest/v1/'+table+'?select=*&order='+order+'&limit=250&offset='+from);out.push(...page);if(page.length<250)return out;if(out.length>20000)throw Error('Limite de consulta atingido');}}
async function refresh(){
 const epoch=++requestEpoch;notice('Consultando dados autorizados…');
 const [a,b,c,d]=await Promise.all([all('ep_records'),all('ep_links'),all('ep_contracts'),all('ep_contract_drafts')]);
 if(epoch!==requestEpoch||!token)return;
 rows=a;links=b;contracts=c;drafts=d;scopes=[...new Set(rows.map(r=>r.scope))];
 notice(rows.length?'Dados atualizados.':'Nenhum registro autorizado. Solicite acesso à gerência.');
 render();
}
async function acceptToken(t,seconds){if(!t)throw Error('Link de acesso inválido');token=t;expiry=Date.now()+Math.max(1,Number(seconds)||3600)*1000;await req('/auth/v1/user');$('login').hidden=true;$('app').hidden=false;$('logout').hidden=false;await refresh();}
function selected(){return filterRows(rows,{scope:$('scope').value,start:$('start').value,end:$('end').value,search:$('search').value.trim()});}
function grid(items){const wrap=el('div',undefined,'metrics');for(const [label,val] of items){const a=el('div',undefined,'metric');a.append(el('span',label,'muted'),el('strong',val));wrap.append(a);}return wrap;}
function table(data,cols,action){const wrap=el('div',undefined,'scroll'),t=el('table'),head=el('thead'),tr=el('tr');for(const [label] of cols)tr.append(el('th',label));if(action)tr.append(el('th','Ação'));head.append(tr);t.append(head);const body=el('tbody');for(const row of data){const line=el('tr');for(const [,get] of cols)line.append(el('td',get(row)??'—'));if(action){const td=el('td');td.append(button('Abrir',()=>action(row)));line.append(td);}body.append(line);}t.append(body);wrap.append(t);if(!data.length)wrap.append(el('p','Nenhum registro neste filtro.','notice'));return wrap;}
const eventCols=[['Data',r=>r.event_date],['Cliente',r=>r.name],['Unidade',r=>scopeLabel(r.scope)],['Salão',r=>r.room],['Status',r=>r.stage||r.legacy_status],['Valor',r=>money(r.amount)]];
function render(){const box=$('content');box.replaceChildren();$('title').textContent=tab;$('subtitle').textContent='Ambiente isolado · '+rows.length+' registros autorizados';for(const b of $('nav').children)b.classList.toggle('active',b.textContent===tab);$('new').hidden=!['Funil','Clientes','Agenda'].includes(tab);const list=selected(),f=list.filter(r=>r.kind==='funil');switch(tab){
 case 'Dashboard':{const m=calc(list);box.append(grid([['Oportunidades',m.opportunities],['Fechados / realizados',m.closed],['Valor dos fechados',money(m.confirmedValue)],['Previsão ponderada (estimativa)',money(m.forecast)],['Calendário legado',m.calendar],['Clientes',m.clients]]),el('p','Indicadores financeiros calculados somente no funil; calendário legado não é somado. Valores ausentes não são presumidos.'),el('h2','Etapas do funil'),grid(STAGES.map(s=>[s,f.filter(r=>r.stage===s).length])));break;}
 case 'Funil':{const board=el('div',undefined,'board');for(const s of STAGES){const lane=el('section',undefined,'lane'),cards=f.filter(r=>r.stage===s);lane.append(el('h3',s+' · '+cards.length));lane.addEventListener('dragover',e=>e.preventDefault());lane.addEventListener('drop',e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain');const r=rows.find(x=>x.id===id&&x.kind==='funil');if(r&&r.stage!==s)moveStage(r,s);});for(const r of cards){const card=el('div',undefined,'card');card.draggable=true;card.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',r.id);e.dataTransfer.effectAllowed='move';});card.append(el('strong',r.name||'Sem nome'),el('p',[r.room||'Salão a definir',r.event_date||'Data a definir',r.shift,r.guests&&r.guests+' convidados'].filter(Boolean).join(' · '),'muted'),el('strong',money(r.amount)),button('Detalhes / movimentar',()=>detail(r)));lane.append(card);}board.append(lane);}box.append(board);break;}
 case 'Calendário':box.append(calendarView(list),el('h2','Agenda comercial atual'),table(f,eventCols,detail),el('h2','Calendário histórico (sem fusão)','section-gap'),table(list.filter(r=>r.kind==='calendario'),eventCols,detail));break;
 case 'Vendas':box.append(table(f.filter(r=>['Fechado','Realizado','Contrato enviado','Assinatura cliente','Assinatura diretoria'].includes(r.stage)),eventCols,detail));break;
 case 'Recuperação':box.append(table(f.filter(r=>RECOVERY.includes(r.stage)),eventCols,detail));break;
 case 'Clientes':box.append(table(list.filter(r=>r.kind==='cliente'),[['Nome',r=>r.name],['Telefone',r=>r.phone],['E-mail',r=>r.email],['Data desejada',r=>r.event_date]],detail),el('h2','Conciliação de registros','section-gap'));renderLinks(box);break;
 case 'Pacotes':{const g=el('div',undefined,'packages');for(const p of root.EVENTOS_PACOTES||[]){const c=el('article',undefined,'card');c.append(el('h3',p.nome),el('p',p.resumo||''),el('p',p.servico+' · '+p.duracao+' · mínimo '+p.minPessoas),el('strong',money(p.valorSemana)+' / '+money(p.valorFimSemana)),el('p','Taxa de serviço: '+p.taxaServicoPct+'%','small'));g.append(c);}box.append(g);break;}
 case 'Agenda':box.append(table(list.filter(r=>r.kind==='agenda'),[['Data',r=>r.event_date],['Horário',r=>r.event_time],['Atividade',r=>r.name],['Status',r=>r.stage]],detail));break;
 case 'Relatórios':box.append(el('p','Exportação autenticada dos registros filtrados. Funil e calendário são identificados separadamente.'),button('Baixar CSV do filtro',()=>exportCsv(list),'primary'),table(list,eventCols,detail));break;
}}
async function moveStage(r,stage){try{const result=await req('/rest/v1/ep_records?id=eq.'+encodeURIComponent(r.id)+'&revision=eq.'+r.revision,{method:'PATCH',body:{stage},headers:{Prefer:'return=representation'}});if(!result?.length)throw Error('Sem permissão ou registro alterado. Atualize os dados.');await refresh();notice('Etapa atualizada no banco.');}catch(e){notice(e.message);}}
function calendarView(list){const panel=el('div',undefined,'panel'),month=el('input');month.type='month';month.value=calendarMonth;month.addEventListener('change',()=>{calendarMonth=month.value;render();});const label=el('label','Mês de referência');label.append(month);panel.append(label,el('p','Funil e calendário legado são exibidos separadamente.'));if(!/^\d{4}-\d{2}$/.test(calendarMonth))return panel;const [y,m]=calendarMonth.split('-').map(Number),grid=el('div',undefined,'calendar-grid');for(const h of ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'])grid.append(el('div',h,'muted'));for(let k=0;k<new Date(y,m-1,1).getDay();k++)grid.append(el('div'));for(let d=1;d<=new Date(y,m,0).getDate();d++){const date=calendarMonth+'-'+String(d).padStart(2,'0');const f=list.filter(r=>r.kind==='funil'&&r.event_date===date),c=list.filter(r=>r.kind==='calendario'&&r.event_date===date);const day=el('div',undefined,'calendar-day');day.append(el('strong',d));if(f.length)day.append(el('span',f.length+' funil','badge'));if(c.length)day.append(el('span',c.length+' legado','muted'));day.append(button('Ver dia',()=>{$('start').value=date;$('end').value=date;render();}));grid.append(day);}panel.append(grid);return panel;}
function renderLinks(box){const map=new Map(rows.map(r=>[r.id,r]));const info=el('p','Vínculos são sugestões. Aceitar registra decisão, sem fundir os registros. Casos ambíguos ou com divergência de unidade exigem revisão administrativa.');box.append(info);const l=links.filter(x=>map.has(x.left_id)&&map.has(x.right_id));box.append(table(l,[['Origem',x=>map.get(x.left_id).name],['Destino',x=>map.get(x.right_id).name],['Evidência',x=>x.basis],['Atenção',x=>[x.ambiguous?'Ambíguo':'',x.unit_conflict?'Unidade divergente':''].filter(Boolean).join(' · ')||'Conferir'],['Decisão',x=>x.decision]],linkDetail));}
async function linkDetail(l){const map=new Map(rows.map(r=>[r.id,r]));$('detail-title').textContent='Conferência de vínculo';const content=$('detail-content');content.replaceChildren(el('p',map.get(l.left_id).name+' ↔ '+map.get(l.right_id).name),el('p','A decisão não mescla os registros.'));if(l.decision==='pending'){for(const decision of ['accepted','rejected']){const b=button(decision==='accepted'?'Confirmar vínculo':'Rejeitar vínculo',async()=>{try{const result=await req('/rest/v1/ep_links?id=eq.'+encodeURIComponent(l.id)+'&decision=eq.pending',{method:'PATCH',body:{decision},headers:{Prefer:'return=representation'}});if(!result.length)throw Error('Registro alterado por outro operador.');$('detail').close();await refresh();}catch(e){notice(e.message);}});if(decision==='accepted'&&(l.ambiguous||l.unit_conflict))b.disabled=true;content.append(b);}}$('detail').showModal();}
function input(label,key,value,options){const l=el('label',label),v=options?el('select'):key==='notes'?el('textarea'):el('input');v.name=key;if(options){for(const x of [...new Set([...options,String(value??'')])]){const o=el('option',x||'A definir');o.value=x;v.append(o);}}else if(key==='event_date'&&(!value||/^\d{4}-\d{2}-\d{2}$/.test(value)))v.type='date';else if(key==='amount'){v.type='number';v.step='any';}v.value=value??'';l.append(v);return l;}
async function detail(r){const existing=!!r.id,editable=r.kind!=='calendario';$('detail-title').textContent=existing?(r.name||'Registro'):'Novo registro';const c=$('detail-content');c.replaceChildren(el('p',scopeLabel(r.scope)+' · '+r.kind+' · '+(r.legacy_status||'Novo registro')));const form=el('form');const f=el('div',undefined,'form-grid');for(const [label,key,opts] of [['Nome','name'],['Telefone','phone'],['E-mail','email'],['Data','event_date'],['Horário','event_time'],['Salão','room',ROOMS],['Turno','shift',['','Almoço','Jantar','Ambos']],['Tipo','event_type'],['Pacote','package',(root.EVENTOS_PACOTES||[]).map(x=>x.nome)],['Convidados','guests'],['Valor','amount'],['Etapa','stage',r.kind==='funil'?[...STAGES,...RECOVERY]:undefined],['Observações','notes']]){const x=input(label,key,r[key],opts);if(!editable)x.lastChild.disabled=true;if(key==='notes')x.classList.add('wide');f.append(x);}if(!existing){const x=input('Unidade','scope',r.scope,['barra','recreio','pendente']);f.prepend(x);}form.append(f);if(editable){const sb=el('button','Salvar no banco','primary');sb.type='submit';form.append(sb);form.addEventListener('submit',async e=>{e.preventDefault();sb.disabled=true;try{const data=Object.fromEntries(new FormData(form));data.amount=data.amount===''?null:data.amount;const body=existing?patchFor(data):{...patchFor(data),kind:r.kind,scope:data.scope};const path='/rest/v1/ep_records'+(existing?'?id=eq.'+encodeURIComponent(r.id)+'&revision=eq.'+r.revision:'');const result=await req(path,{method:existing?'PATCH':'POST',body,headers:{Prefer:'return=representation'}});if(!result?.length)throw Error('Sem permissão ou registro alterado. Atualize antes de tentar.');$('detail').close();await refresh();notice('Registro salvo.');}catch(e){const p=el('p',e.message,'notice');form.append(p);}finally{sb.disabled=false;}});}c.append(form);if(existing){const id=r.id;c.append(el('h3','Contratos','section-gap'));const docs=contracts.filter(x=>x.record_id===id);if(!docs.length)c.append(el('p','Nenhum contrato verificado pelo DocSales. Envio externo desativado nesta homologação.'));for(const doc of docs){c.append(el('p','Contrato: '+doc.state));if(doc.state==='signed'&&doc.object_path)c.append(button('Baixar PDF assinado',()=>download(doc)));}renderContractDraft(c,r);renderDocuments(c,r);const history=el('div');c.append(el('h3','Histórico de alterações','section-gap'),history);req('/rest/v1/ep_history?record_id=eq.'+encodeURIComponent(id)+'&order=at.desc&limit=50').then(a=>{if(c.contains(history))history.replaceChildren(...a.map(h=>el('p',h.at+' · '+(h.from_stage||'')+' → '+(h.to_stage||''))));}).catch(()=>{if(c.contains(history))history.textContent='Histórico indisponível.';});}$('detail').showModal();}
function renderContractDraft(c,r){
 if(r.kind!=='funil'||!['Fechado','Realizado'].includes(r.stage))return;
 const previous=drafts.filter(x=>x.record_id===r.id);
 if(previous.some(x=>x.record_revision===r.revision)){c.append(el('p','Minuta solicitada para esta versão. Nenhum documento foi enviado.'));return;}
 if(previous.length)c.append(el('p','Há uma solicitação de minuta de versão anterior. Revise os dados antes de solicitar outra.'));
 const status=el('p','A solicitação é interna; não gera PDF nem envia contrato.','muted');
 const btn=button('Solicitar minuta (sem envio)',async()=>{
  btn.disabled=true;
  try{
   const result=await req('/rest/v1/ep_contract_drafts',{method:'POST',body:{record_id:r.id,record_revision:r.revision},headers:{Prefer:'return=representation'}});
   if(!result?.length)throw Error('Solicitação não confirmada.');
   drafts.push(...result);
   status.textContent='Minuta solicitada. Nenhum contrato enviado.';
   btn.remove();
   await refresh();
  }catch(e){status.textContent=e.message;if(btn.isConnected)btn.disabled=false;}
 });
 c.append(status,btn);
}
const PDF_BUCKET='eventos-contratos-private';
const MAX_PDF=10*1024*1024;
function savePdf(bytes,name){const u=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));const a=el('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
async function pdfBytes(file,limit=MAX_PDF){
 if(!file||file.size<8||file.size>limit)throw Error('PDF inválido ou acima do limite de tamanho.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw Error('Selecione um PDF válido.');
 return bytes;
}
function storagePath(path){return path.split('/').map(encodeURIComponent).join('/');}
async function storageFetch(path,{method='GET',body,headers={}}={}){
 if(!token||Date.now()>=expiry){clear();throw Error('Sessão expirada.');}
 const r=await fetch(config.url+'/storage/v1/'+path,{method,headers:{apikey:config.key,Authorization:'Bearer '+token,...headers},body,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
 if(!r.ok)throw Error('Não foi possível acessar o PDF ('+r.status+'). Confira a permissão.');
 return r;
}
async function download(doc,status){try{
 const response=await storageFetch('object/authenticated/'+PDF_BUCKET+'/'+storagePath(doc.object_path));
 const bytes=await pdfBytes(await response.blob());
 savePdf(bytes,doc.state==='signed'?'contrato-assinado.pdf':'contrato-anexado.pdf');
 if(status)status.textContent='Download concluído.';
 }catch(e){if(status)status.textContent=e.message;else notice(e.message);}
}
function renderDocuments(c,r){
 if(r.kind!=='funil')return;
 c.append(button('Baixar resumo do evento (PDF)',()=>{try{savePdf(root.EP_SUMMARY.generate(r),'resumo-evento.pdf');}catch(e){notice(e.message);}}));
 c.append(el('p','Resumo interno sem validade contratual; utiliza somente os dados salvos.','small'));
 const section=el('section',undefined,'panel'),status=el('p','Carregando anexos…','muted'),list=el('div');
 section.append(el('h3','Contratos anexados'),status,list);c.append(section);
 const prefix='manual/'+r.id;
 async function load(){
  const found=[];
  for(let offset=0;;offset+=100){
   const batch=await req('/storage/v1/object/list/'+PDF_BUCKET,{method:'POST',body:{prefix,limit:100,offset,sortBy:{column:'created_at',order:'desc'}}});
   found.push(...batch);
   if(batch.length<100||offset>=900)break;
  }
  if(!c.contains(section))return;
  const docs=found.filter(x=>x.id&&/^[0-9a-f-]{36}\.pdf$/.test(x.name));
  list.replaceChildren();
  status.textContent=docs.length?docs.length+' PDF(s) anexado(s) manualmente. Assinatura não verificada pelo DocSales.':'Nenhum PDF anexado manualmente.';
  docs.forEach((d,i)=>{const row=el('div',undefined,'card');row.append(el('p','Anexo '+(i+1)+' · '+(d.created_at?new Date(d.created_at).toLocaleString('pt-BR'):'Data indisponível')),button('Baixar anexo',()=>download({object_path:prefix+'/'+d.name},status)));list.append(row);});
 }
 load().catch(e=>{if(c.contains(section))status.textContent=e.message;});
 if(!['Fechado','Realizado'].includes(r.stage))return;
 const field=el('input');field.type='file';field.accept='application/pdf,.pdf';field.setAttribute('aria-label','Selecionar contrato PDF');
 const upload=button('Anexar PDF privado',async()=>{
  upload.disabled=true;
  try{
   const file=field.files[0];if(!file)throw Error('Selecione um PDF.');
   const bytes=await pdfBytes(file,6*1024*1024);
   const filename=crypto.randomUUID()+'.pdf';
   await storageFetch('object/'+PDF_BUCKET+'/'+storagePath(prefix+'/'+filename),{method:'POST',body:bytes,headers:{'Content-Type':'application/pdf','x-upsert':'false'}});
   field.value='';await load();
  }catch(e){status.textContent=e.message;}finally{upload.disabled=false;}
 });
 section.append(el('p','Anexe um contrato existente (até 6 MB). O arquivo fica privado, sem envio externo e sem certificação automática.','small'),field,upload);
}
function exportCsv(list){const keys=['kind','name','event_date','scope','room','stage','amount','phone'];const text=[keys.join(';'),...list.map(r=>keys.map(k=>csvCell(r[k])).join(';'))].join('\n');const url=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='eventos-homologacao.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
for(const t of TABS)$('nav').append(button(t,()=>{tab=t;render();}));
$('login-form').addEventListener('submit',async e=>{e.preventDefault();try{const redirect=location.origin+location.pathname;if(!/^https:\/\//.test(redirect)&&location.hostname!=='localhost')throw Error('A autenticação requer origem HTTPS autorizada.');await req('/auth/v1/otp?redirect_to='+encodeURIComponent(redirect),{auth:false,method:'POST',body:{email:$('email').value.trim(),create_user:true}});loginMsg('Se autorizado, verifique seu e-mail. Abra o link de acesso ou informe o código recebido.');$('otp-form').hidden=false;}catch(e){loginMsg(e.message);}});
$('otp-form').addEventListener('submit',async e=>{e.preventDefault();try{const x=await req('/auth/v1/verify',{auth:false,method:'POST',body:{email:$('email').value.trim(),token:$('otp').value.trim(),type:'email'}});await acceptToken(x.access_token,x.expires_in);}catch(e){clear();loginMsg(e.message);}});
$('logout').addEventListener('click',async()=>{try{await req('/auth/v1/logout',{method:'POST'});}catch{}finally{clear();loginMsg('Sessão encerrada.');}});
$('reload').addEventListener('click',()=>refresh().catch(e=>notice(e.message)));for(const id of ['scope','start','end','search'])$(id).addEventListener('input',render);
$('new').addEventListener('click',()=>detail(safeDraft(tab==='Funil'?'funil':tab==='Clientes'?'cliente':'agenda',scopes.includes('pendente')?'pendente':scopes[0]||'pendente')));
$('close').addEventListener('click',()=>$('detail').close());
const hash=new URLSearchParams(location.hash.slice(1));if(hash.has('access_token')){history.replaceState(null,'',location.pathname+location.search);acceptToken(hash.get('access_token'),hash.get('expires_in')).catch(e=>{clear();loginMsg(e.message);});}
})(typeof window==='undefined'?globalThis:window);
