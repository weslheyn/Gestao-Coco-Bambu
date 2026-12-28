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
const otpRequestBody=email=>({email:String(email).trim(),create_user:false});
const isAuthOrigin=loc=>loc.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(loc.hostname);
const dateLabel=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('/'):v||'Data a definir';

// Advisory only: no inferred unit, no booking guarantee, no destructive reconciliation.
const roomParts=room=>{
 const value=String(room||'').trim().toLocaleLowerCase('pt-BR');
 const parts={'salão vasto':['vasto'],'salão barra':['barra'],'salão beira mar':['beira'],'varanda':['varanda'],'salão barra + beira mar + varanda':['barra','beira','varanda']};
 return parts[value]||null;
};
const shiftParts=shift=>({'almoço':['almoço'],'jantar':['jantar'],'ambos':['almoço','jantar']}[String(shift||'').trim().toLocaleLowerCase('pt-BR')]||null);
const overlaps=(a,b)=>a.some(x=>b.includes(x));
const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
function roomAvailability(records,query){
 const result={state:'incomplete',confirmed:0,negotiation:0,review:0,legacy:0};
 const rooms=roomParts(query.room),shifts=shiftParts(query.shift);
 if(!['barra','recreio'].includes(query.scope)||!validDate(query.event_date)||!rooms||!shifts)return result;
 for(const r of records){
  if((query.id&&r.id===query.id)||r.event_date!==query.event_date||!['funil','calendario'].includes(r.kind))continue;
  if(r.scope!==query.scope&&r.scope!=='pendente')continue;
  if(r.kind==='funil'&&['Cancelado','Perdido','Perdido/Cancelado'].includes(r.stage))continue;
  const rp=roomParts(r.room),sp=shiftParts(r.shift);
  if((rp&&!overlaps(rooms,rp))||(sp&&!overlaps(shifts,sp)))continue;
  if(r.kind==='calendario'){result.legacy++;continue;}
  if(r.scope==='pendente'||!rp||!sp||!STAGES.includes(r.stage)){result.review++;continue;}
  if(['Fechado','Realizado'].includes(r.stage))result.confirmed++;
  else result.negotiation++;
 }
 result.state=result.confirmed?'conflict':result.review||result.legacy?'review':result.negotiation?'negotiation':'clear';
 return result;
}
const availabilityLabels={incomplete:'Preencha unidade, data, salão e turno',conflict:'Conflito com evento fechado/realizado',review:'Conferência necessária',negotiation:'Há negociação no período',clear:'Sem conflito identificado nos dados visíveis'};

const LINK_STAGES=['Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado'];
const canRequestLink=r=>r?.kind==='funil'&&!!r.id&&LINK_STAGES.includes(r.stage)&&Number.isSafeInteger(Number(r.revision))&&Number(r.revision)>0;
function contractLinkPayload(r,value){
 const provider_id=String(value??'').trim();
 if(!canRequestLink(r)||!/^[-a-zA-Z0-9_]{1,120}$/.test(provider_id))throw Error('Informe o ID canônico do DocSales (não a URL nem o código de acesso).');
 return {record_id:r.id,record_revision:r.revision,provider_id};
}

const DRAFT_STAGES=['Reunião de alinhamento','Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado'];
const DRAFT_FIELDS={document_identifier:32,billing_address:500,signer_name:160,payment_terms:1000};
const modelIntent=scope=>({barra:'barra_standard',recreio:'recreio_standard'}[scope]||null);
const mayPrepare=r=>r?.kind==='funil'&&!!r.id&&DRAFT_STAGES.includes(r.stage)&&!!modelIntent(r.scope);
function preparationPayload(r,fields){
 if(!mayPrepare(r))throw Error('Confirme a unidade e a etapa comercial do evento.');
 const result={model_intent:modelIntent(r.scope)};
 for(const [key,max] of Object.entries(DRAFT_FIELDS)){const value=String(fields[key]??'').trim();if(value.length>max)throw Error('Campo de preparação excede o limite.');result[key]=value;}
 return result;
}
function draftChecklist(r,fields){
 return [['Contratante',!!String(r.name||'').trim()],['Contato por e-mail',/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(r.email||''))],['Data do evento',validDate(r.event_date)],['Salão',!!roomParts(r.room)],['Turno',!!shiftParts(r.shift)],['Pacote',!!String(r.package||'').trim()],['Convidados',Number(r.guests)>0],['Valor',r.amount!==null&&r.amount!==''&&Number(r.amount)>0],['CPF/CNPJ informado',!!String(fields.document_identifier||'').trim()],['Endereço',!!String(fields.billing_address||'').trim()],['Responsável pela assinatura',!!String(fields.signer_name||'').trim()],['Condições de pagamento',!!String(fields.payment_terms||'').trim()]];
}

const FIN_KEYS=['people','price','rate','extra_people','extra_price','extra_rate','consumption_rate'];
function parseFinanceNumber(v){
 if(v===null||v===undefined||String(v).trim()==='')return 0;
 let s=String(v).trim();if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');
 if(!/^\d+(?:\.\d{1,2})?$/.test(s))throw Error('Use valores não negativos com até duas casas decimais.');
 const n=Number(s);if(!Number.isFinite(n)||n>100000000)throw Error('Valor fora do limite.');return n;
}
function financialValues(values){
 const f={};for(const k of FIN_KEYS){f[k]=parseFinanceNumber(values[k]);if(k.endsWith('rate')&&f[k]>100)throw Error('Taxa deve ficar entre 0 e 100%.');if(['people','extra_people'].includes(k)&&(!Number.isInteger(f[k])||f[k]>1000000))throw Error('Quantidade deve ser um número inteiro.');}
 if(!Array.isArray(values.extras)||values.extras.length>50)throw Error('Máximo de 50 consumos extras.');
 f.extras=values.extras.map(parseFinanceNumber);
 const cents=n=>BigInt(Math.round(n*100)),part=(base,rate)=>{const fee=(base*cents(rate)+5000n)/10000n;return {base:Number(base)/100,fee:Number(fee)/100,total:Number(base+fee)/100,cents:base+fee};};
 const A=part(BigInt(f.people)*cents(f.price),f.rate),B=part(BigInt(f.extra_people)*cents(f.extra_price),f.extra_rate),C=part(f.extras.reduce((s,v)=>s+cents(v),0n),f.consumption_rate);
 const sum=A.cents+B.cents+C.cents;if(sum>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Total fora do limite seguro.');
 return {financial:f,A,B,C,total:Number(sum)/100};
}
const calendarEvents=rs=>rs.filter(r=>['funil','calendario'].includes(r.kind)&&validDate(r.event_date));
function initialCalendarMonth(rs,today){
 const month=today.slice(0,7),dates=calendarEvents(rs).map(r=>r.event_date).sort();
 return dates.some(x=>x.startsWith(month))?month:(dates.find(x=>x>=today)||dates.at(-1)||today).slice(0,7);
}
const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};

if(typeof module!=='undefined'&&module.exports){module.exports={STAGES,RECOVERY,TABS,filterRows,calc,csvCell,patchFor,safeDraft,otpRequestBody,isAuthOrigin,dateLabel,roomAvailability,roomParts,shiftParts,validDate,canRequestLink,contractLinkPayload,modelIntent,mayPrepare,preparationPayload,draftChecklist,parseFinanceNumber,financialValues,calendarEvents,initialCalendarMonth};return;}
const $=id=>document.getElementById(id), config=root.EP_CONFIG;
let calendarMonth='',calendarDay='',calendarShowList=false,calendarAvailability=false;
let token='', rows=[], legacyFinancials=[], links=[], contracts=[], drafts=[], linkRequests=[], canLink=false, tab='Dashboard', requestEpoch=0, expiry=0, scopes=[];
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e;};
const button=(label,fn,cls)=>{const e=el('button',label,cls);e.type='button';e.addEventListener('click',fn);return e;};
function notice(t){$('notice').textContent=t;}
function loginMsg(t){$('login-msg').textContent=t;}
function clear(){calendarMonth='';calendarDay='';requestEpoch++;token='';expiry=0;rows=[];legacyFinancials=[];links=[];contracts=[];drafts=[];linkRequests=[];canLink=false;scopes=[];$('content').replaceChildren();$('detail-content').replaceChildren();if($('detail').open)$('detail').close();$('app').hidden=true;$('logout').hidden=true;$('login').hidden=false;}
async function req(path,{method='GET',body,auth=true,headers={}}={}){
 if(!path.startsWith('/')||path.startsWith('//'))throw Error('Caminho inválido');
 if(auth&&(!token||Date.now()>=expiry)){clear();throw Error('Sessão expirada. Entre novamente.');}
 const h={apikey:config.key,...headers};if(auth)h.Authorization='Bearer '+token;if(body!==undefined)h['Content-Type']='application/json';
 const res=await fetch(config.url+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
 if(!res.ok){if(res.status===401&&auth)clear();if(path==='/functions/v1/ep-docsales-link'){try{const data=await res.json();if(typeof data.error==='string'&&data.error.length<=240)throw Error(data.error);}catch(e){if(e instanceof Error&&e.name!=='SyntaxError')throw e;}}throw Error('Não foi possível concluir ('+res.status+'). Confira acesso ou tente novamente.');}
 const t=await res.text();return t?JSON.parse(t):null;
}
async function all(table,order='id',columns='*'){let out=[];for(let from=0;;from+=250){const page=await req('/rest/v1/'+table+'?select='+columns+'&order='+order+'&limit=250&offset='+from);out.push(...page);if(page.length<250)return out;if(out.length>20000)throw Error('Limite de consulta atingido');}}
async function refresh(){
 const epoch=++requestEpoch;notice('Consultando dados autorizados…');
 const [a,b,c,d,permission,legacy]=await Promise.all([all('ep_records'),all('ep_links'),all('ep_contracts'),all('ep_contract_drafts','id','id,record_id,record_revision,model_intent,draft_revision,state'),req('/rest/v1/rpc/ep_can_request_contract_link',{method:'POST',body:{}}),all('ep_financial_legacy','record_id')]);
 const requests=permission===true?await all('ep_contract_link_requests'):[];
 if(epoch!==requestEpoch||!token)return;
 rows=a;legacyFinancials=legacy;links=b;contracts=c;drafts=d;canLink=permission===true;linkRequests=requests;scopes=[...new Set(rows.map(r=>r.scope))];
 notice(rows.length?'Dados atualizados.':'Nenhum registro autorizado. Solicite acesso à gerência.');
 render();
}
async function acceptToken(t,seconds){if(!t)throw Error('Link de acesso inválido');token=t;expiry=Date.now()+Math.max(1,Number(seconds)||3600)*1000;await req('/auth/v1/user');$('login').hidden=true;$('app').hidden=false;$('logout').hidden=false;await refresh();}
function selected(){return filterRows(rows,{scope:$('scope').value,start:$('start').value,end:$('end').value,search:$('search').value.trim()});}
function grid(items,style=''){const wrap=el('div',undefined,'metrics'+(style?' '+style:''));for(const [label,val] of items){const a=el('div',undefined,'metric');a.append(el('span',label,'muted'),el('strong',val));wrap.append(a);}return wrap;}
function table(data,cols,action){const wrap=el('div',undefined,'scroll'),t=el('table'),head=el('thead'),tr=el('tr');for(const [label] of cols)tr.append(el('th',label));if(action)tr.append(el('th','Ação'));head.append(tr);t.append(head);const body=el('tbody');for(const row of data){const line=el('tr');for(const [,get] of cols)line.append(el('td',get(row)??'—'));if(action){const td=el('td');td.append(button('Abrir',()=>action(row)));line.append(td);}body.append(line);}t.append(body);wrap.append(t);if(!data.length)wrap.append(el('p','Nenhum registro neste filtro.','notice'));return wrap;}
const eventCols=[['Data',r=>r.event_date],['Cliente',r=>r.name],['Unidade',r=>scopeLabel(r.scope)],['Salão',r=>r.room],['Status',r=>r.stage||r.legacy_status],['Valor',r=>money(r.amount)]];
function render(){const box=$('content');box.replaceChildren();$('title').textContent=tab;$('subtitle').textContent='Ambiente isolado · '+rows.length+' registros autorizados';for(const b of $('nav').children){const active=b.textContent===tab;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}$('new').hidden=!['Funil','Clientes','Agenda'].includes(tab);for(const id of ['start','end'])$(id).parentElement.hidden=tab==='Calendário';const list=tab==='Calendário'?filterRows(rows,{scope:$('scope').value,search:$('search').value.trim()}):selected(),f=list.filter(r=>r.kind==='funil');switch(tab){
 case 'Dashboard':{const m=calc(list);box.append(grid([['Oportunidades',m.opportunities],['Fechados / realizados',m.closed],['Valor dos fechados',money(m.confirmedValue)],['Previsão ponderada (estimativa)',money(m.forecast)],['Calendário legado',m.calendar],['Clientes',m.clients]]),el('p','Indicadores financeiros calculados somente no funil; calendário legado não é somado. Valores ausentes não são presumidos.'),el('h2','Etapas do funil'),grid(STAGES.map(s=>[s,f.filter(r=>r.stage===s).length]),'stage-metrics'));break;}
 case 'Funil':{const board=el('div',undefined,'board');for(const s of STAGES){const lane=el('section',undefined,'lane'),cards=f.filter(r=>r.stage===s);const head=el('div',undefined,'lane-head');head.append(el('h3',s),el('span',cards.length,'lane-count'));lane.append(head);lane.addEventListener('dragover',e=>e.preventDefault());lane.addEventListener('drop',e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain');const r=rows.find(x=>x.id===id&&x.kind==='funil');if(r&&r.stage!==s)moveStage(r,s);});for(const r of cards){const card=el('div',undefined,'card event-card');card.draggable=true;card.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',r.id);e.dataTransfer.effectAllowed='move';});card.append(el('span',scopeLabel(r.scope),'event-unit'),el('strong',r.name||'Sem nome','event-name'),el('span',r.room||'Salão a definir','event-room'),el('p',[dateLabel(r.event_date),r.event_time,r.shift].filter(Boolean).join(' · '),'event-meta'),el('p',r.guests?r.guests+' convidados':'Convidados a definir','event-meta'),el('strong',money(r.amount),'event-value'),button('Detalhes / movimentar',()=>detail(r)));lane.append(card);}board.append(lane);}box.append(board);break;}
 case 'Calendário':box.append(calendarView(list));break;
 case 'Vendas':box.append(table(f.filter(r=>['Fechado','Realizado','Contrato enviado','Assinatura cliente','Assinatura diretoria'].includes(r.stage)),eventCols,detail));break;
 case 'Recuperação':box.append(table(f.filter(r=>RECOVERY.includes(r.stage)),eventCols,detail));break;
 case 'Clientes':box.append(table(list.filter(r=>r.kind==='cliente'),[['Nome',r=>r.name],['Telefone',r=>r.phone],['E-mail',r=>r.email],['Data desejada',r=>r.event_date]],detail),el('h2','Conciliação de registros','section-gap'));renderLinks(box);break;
 case 'Pacotes':{const g=el('div',undefined,'packages');for(const p of root.EVENTOS_PACOTES||[]){const c=el('article',undefined,'card');c.append(el('h3',p.nome),el('p',p.resumo||''),el('p',p.servico+' · '+p.duracao+' · mínimo '+p.minPessoas),el('strong',money(p.valorSemana)+' / '+money(p.valorFimSemana)),el('p','Taxa de serviço: '+p.taxaServicoPct+'%','small'));g.append(c);}box.append(g);break;}
 case 'Agenda':box.append(table(list.filter(r=>r.kind==='agenda'),[['Data',r=>r.event_date],['Horário',r=>r.event_time],['Atividade',r=>r.name],['Status',r=>r.stage]],detail));break;
 case 'Relatórios':box.append(el('p','Exportação autenticada dos registros filtrados. Funil e calendário são identificados separadamente.'),button('Baixar CSV do filtro',()=>exportCsv(list),'primary'),table(list,eventCols,detail));break;
}}
async function moveStage(r,stage){try{const result=await req('/rest/v1/ep_records?id=eq.'+encodeURIComponent(r.id)+'&revision=eq.'+r.revision,{method:'PATCH',body:{stage},headers:{Prefer:'return=representation'}});if(!result?.length)throw Error('Sem permissão ou registro alterado. Atualize os dados.');await refresh();notice('Etapa atualizada no banco.');}catch(e){notice(e.message);}}

function availabilityOutput(out,result){
 out.className='availability-result availability-'+result.state;
 out.replaceChildren(el('strong',availabilityLabels[result.state]),el('p',result.state==='incomplete'?'A consulta é apenas indicativa.':[
 result.confirmed+' fechado(s)/realizado(s)',result.negotiation+' negociação(ões)',result.review+' pendência(s) de classificação',result.legacy+' registro(s) legado(s) para conferir'].join(' · '),'small'),
 el('p','Consulta apenas aos registros autorizados. Não reserva nem garante disponibilidade; confirme a unidade, o espaço e o calendário histórico com a gerência.','small'));
}
let availabilityCriteria={scope:'',event_date:'',shift:'',room:''};
function availabilityPanel(){
 if(!scopes.includes(availabilityCriteria.scope))availabilityCriteria.scope='';
 const p=el('section',undefined,'panel availability-panel'),fields=el('div',undefined,'form-grid'),out=el('div');
 out.setAttribute('role','status');out.setAttribute('aria-live','polite');
 p.append(el('h2','Disponibilidade dos salões'),el('p','Consulta por unidade, data, salão e turno — independente dos filtros de pesquisa.','muted'));
 for(const [label,key,opts] of [['Unidade','scope',['',...['barra','recreio'].filter(x=>scopes.includes(x))]],['Data','event_date'],['Salão','room',['',...ROOMS.filter(x=>x!=='A definir')]],['Turno','shift',['','Almoço','Jantar','Ambos']]]){
  const x=input(label,key,availabilityCriteria[key],opts),v=x.lastChild;
  if(key==='scope')for(const o of v.options)o.textContent=o.value?scopeLabel(o.value):'Selecione a unidade';
  v.addEventListener('change',()=>{availabilityCriteria[key]=v.value;availabilityOutput(out,roomAvailability(rows,availabilityCriteria));});fields.append(x);
 }
 p.append(fields,out);availabilityOutput(out,roomAvailability(rows,availabilityCriteria));return p;
}

function calendarView(list){
 const panel=el('section',undefined,'panel calendar-panel'),events=calendarEvents(list),today=localToday();
 if(!calendarMonth)calendarMonth=initialCalendarMonth(events,today);
 const head=el('div',undefined,'calendar-header'),nav=el('div',undefined,'calendar-nav'),month=el('input');month.type='month';month.value=calendarMonth;month.setAttribute('aria-label','Mês de referência');
 const go=m=>{calendarMonth=m;calendarDay='';render();};const step=n=>{const [y,m]=calendarMonth.split('-').map(Number),d=new Date(y,m-1+n,1);go(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'));};
 const prev=button('‹',()=>step(-1)),next=button('›',()=>step(1));prev.setAttribute('aria-label','Mês anterior');next.setAttribute('aria-label','Próximo mês');
 month.addEventListener('change',()=>{if(/^\d{4}-\d{2}$/.test(month.value))go(month.value);});
 nav.append(prev,month,next,button('Hoje',()=>go(today.slice(0,7))));
 const actions=el('div',undefined,'calendar-actions');actions.append(button('Novo evento',()=>detail({...safeDraft('funil',$('scope').value||scopes[0]||'pendente'),event_date:calendarDay||today}),'primary'),button('Disponibilidade',()=>{calendarAvailability=!calendarAvailability;render();}),button(calendarShowList?'Ocultar lista':'Lista do mês',()=>{calendarShowList=!calendarShowList;render();}));
 head.append(nav,actions);panel.append(head);
 const monthly=events.filter(r=>r.event_date.startsWith(calendarMonth)).sort((a,b)=>(a.event_date+' '+(a.event_time||'')).localeCompare(b.event_date+' '+(b.event_time||'')));
 const legend=el('div',undefined,'calendar-legend');legend.append(el('span',monthly.length+' registros no mês'),el('span','Fechado / realizado','cal-legend confirmed'),el('span','Em negociação','cal-legend active'),el('span','Histórico','cal-legend legacy'));panel.append(legend);
 if(calendarAvailability)panel.append(availabilityPanel());
 if(!monthly.length){const info=el('div',undefined,'calendar-empty');info.append(el('span','Nenhum registro neste mês com os filtros atuais.'));const first=events.find(r=>r.event_date>=today)||events.at(-1);if(first&&first.event_date.slice(0,7)!==calendarMonth)info.append(button('Ir para mês com eventos',()=>go(first.event_date.slice(0,7))));panel.append(info);}
 const [y,m]=calendarMonth.split('-').map(Number),g=el('div',undefined,'calendar-grid calendar-grid-events');for(const h of ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'])g.append(el('div',h,'calendar-weekday'));
 for(let k=0;k<new Date(y,m-1,1).getDay();k++)g.append(el('div',undefined,'calendar-spacer'));
 for(let d=1;d<=new Date(y,m,0).getDate();d++){
  const date=calendarMonth+'-'+String(d).padStart(2,'0'),items=monthly.filter(r=>r.event_date===date),day=el('div',undefined,'calendar-day'+(date===today?' is-today':'')+(date===calendarDay?' is-selected':''));
  const dayHead=button(String(d),()=>{calendarDay=date;render();},'calendar-date');dayHead.setAttribute('aria-label','Ver eventos de '+dateLabel(date));day.append(dayHead);
  for(const r of items.slice(0,3)){
   const type=r.kind==='calendario'?'legacy':['Fechado','Realizado'].includes(r.stage)?'confirmed':['Cancelado','Perdido','Perdido/Cancelado'].includes(r.stage)?'inactive':'active';
   const chip=button('',()=>detail(r),'calendar-event '+type);
   chip.append(el('strong',r.name||'Evento sem nome'),el('span',[r.event_time,scopeLabel(r.scope),r.room||'Salão a definir'].filter(Boolean).join(' · '),'calendar-event-meta'));
   chip.title=[r.name,r.stage||r.legacy_status,r.room,r.event_time].filter(Boolean).join(' · ');day.append(chip);
  }
  if(items.length>3)day.append(button('+'+(items.length-3)+' eventos',()=>{calendarDay=date;render();},'calendar-more'));g.append(day);
 }
 panel.append(g);
 if(calendarDay){const selected=monthly.filter(r=>r.event_date===calendarDay),detailPanel=el('section',undefined,'calendar-day-list');detailPanel.append(el('h3','Eventos de '+dateLabel(calendarDay)),table(selected,eventCols,detail));panel.append(detailPanel);}
 if(calendarShowList){panel.append(el('h3','Lista de eventos do mês'),table(monthly,[['Origem',r=>r.kind==='calendario'?'Histórico':'Funil'],...eventCols],detail));}
 return panel;
}
function renderLinks(box){const map=new Map(rows.map(r=>[r.id,r]));const info=el('p','Vínculos são sugestões. Aceitar registra decisão, sem fundir os registros. Casos ambíguos ou com divergência de unidade exigem revisão administrativa.');box.append(info);const l=links.filter(x=>map.has(x.left_id)&&map.has(x.right_id));box.append(table(l,[['Origem',x=>map.get(x.left_id).name],['Destino',x=>map.get(x.right_id).name],['Evidência',x=>x.basis],['Atenção',x=>[x.ambiguous?'Ambíguo':'',x.unit_conflict?'Unidade divergente':''].filter(Boolean).join(' · ')||'Conferir'],['Decisão',x=>x.decision]],linkDetail));}
async function linkDetail(l){const map=new Map(rows.map(r=>[r.id,r]));$('detail-title').textContent='Conferência de vínculo';const content=$('detail-content');content.replaceChildren(el('p',map.get(l.left_id).name+' ↔ '+map.get(l.right_id).name),el('p','A decisão não mescla os registros.'));if(l.decision==='pending'){for(const decision of ['accepted','rejected']){const b=button(decision==='accepted'?'Confirmar vínculo':'Rejeitar vínculo',async()=>{try{const result=await req('/rest/v1/ep_links?id=eq.'+encodeURIComponent(l.id)+'&decision=eq.pending',{method:'PATCH',body:{decision},headers:{Prefer:'return=representation'}});if(!result.length)throw Error('Registro alterado por outro operador.');$('detail').close();await refresh();}catch(e){notice(e.message);}});if(decision==='accepted'&&(l.ambiguous||l.unit_conflict))b.disabled=true;content.append(b);}}$('detail').showModal();}
function input(label,key,value,options){const l=el('label',label),v=options?el('select'):key==='notes'?el('textarea'):el('input');v.name=key;if(options){for(const x of [...new Set([...options,String(value??'')])]){const o=el('option',x||'A definir');o.value=x;v.append(o);}}else if(key==='event_date'&&(!value||/^\d{4}-\d{2}-\d{2}$/.test(value)))v.type='date';else if(key==='amount'){v.type='number';v.step='any';}v.value=value??'';l.append(v);return l;}
function renderUnitClassification(c,r){
 if(!canLink||r.kind!=='funil'||r.scope!=='pendente'||!r.id)return;
 const box=el('section',undefined,'panel contract-prep'),select=input('Unidade confirmada','confirmed_scope','',['','barra','recreio']),v=select.lastChild;
 for(const option of v.options)option.textContent=option.value?scopeLabel(option.value):'Selecione após conferir';
 const label=el('label',undefined,'confirm-unit'),check=el('input');check.type='checkbox';label.append(check,el('span','Conferi a unidade deste evento. A classificação será registrada no histórico.'));
 const status=el('p','','small');status.setAttribute('role','status');
 const btn=button('Confirmar unidade do evento',async()=>{
  btn.disabled=true;
  try{
   const revision=await req('/rest/v1/rpc/ep_classify_event_unit',{method:'POST',body:{p_record:r.id,p_revision:r.revision,p_scope:v.value}});
   if(!Number.isFinite(Number(revision))||Number(revision)<=Number(r.revision))throw Error('Classificação não confirmada.');
   await refresh();const saved=rows.find(x=>x.id===r.id);
   if($('detail').open)$('detail').close();if(saved)await detail(saved);notice('Unidade confirmada e registrada no histórico.');
  }catch(e){status.textContent=e.message;btn.disabled=false;}
 },'primary');
 const change=()=>{btn.disabled=!(check.checked&&['barra','recreio'].includes(v.value));};check.addEventListener('change',change);v.addEventListener('change',()=>{check.checked=false;change();});change();
 box.append(el('h3','Classificação da unidade'),el('p','A unidade histórica não foi confirmada. Selecione somente após consultar o registro original. A classificação não altera os dados de origem.','small'),select,label,btn,status);c.append(box);
}

function renderBudget(form,r){
 const prior=r.financial||legacyFinancials.find(x=>x.record_id===r.id)?.financial||null, values=prior||{people:r.guests||'',price:'',rate:13,extra_people:0,extra_price:0,extra_rate:13,consumption_rate:13,extras:[0,0]};
 let dirty=false;
 const panel=el('section',undefined,'budget-panel'),title=el('div',undefined,'budget-title'),layout=el('div',undefined,'budget-grid');
 title.append(el('h2','Orçamento do evento'),el('span',r.amount===null||r.amount===undefined?'Sem valor registrado':'Valor registrado: '+money(r.amount),'budget-current'));panel.append(title);
 const inputs={}, extras=[],blocks=[],summary=el('section',undefined,'budget-summary');summary.append(el('h3','Resumo financeiro'));
 function field(card,label,key,value){const l=input(label,'fin_'+key,value??'');const v=l.lastChild;v.inputMode=['people','extra_people'].includes(key)?'numeric':'decimal';v.autocomplete='off';inputs[key]=v;card.append(l);}
 function section(letter,title){const p=el('section',undefined,'budget-card');const h=el('h3');h.append(el('span',letter,'budget-letter'),el('span',title));p.append(h);layout.append(p);return p;}
 const A=section('A','Contrato base');field(A,'Quantidade de pessoas','people',values.people);field(A,'Valor por pessoa (sem taxa)','price',values.price);field(A,'Taxa de serviço (%)','rate',values.rate??13);
 const usePackage=button('Usar valores do pacote',()=>{const p=(root.EVENTOS_PACOTES||[]).find(x=>x.nome===form.elements.package?.value);const date=form.elements.event_date?.value;if(!p||!validDate(date)){msg.textContent='Selecione o pacote e uma data válida.';return;}const day=new Date(date+'T12:00:00Z').getUTCDay();inputs.price.value=day===0||day===6?p.valorFimSemana:p.valorSemana;inputs.rate.value=p.taxaServicoPct;dirty=true;update();});
 A.append(usePackage);
 const B=section('B','Pessoas excedentes');field(B,'Quantidade excedente','extra_people',values.extra_people);field(B,'Valor por pessoa (sem taxa)','extra_price',values.extra_price);field(B,'Taxa de serviço (%)','extra_rate',values.extra_rate??values.rate??13);
 const C=section('C','Consumos extras');const extraWrap=el('div',undefined,'budget-extras');C.append(extraWrap);
 function addExtra(value){if(extras.length>=50)return;const row=el('div',undefined,'budget-extra-row'),l=input('Consumo extra','fin_extra',value??''),v=l.lastChild;v.inputMode='decimal';v.autocomplete='off';const remove=button('×',()=>{const index=extras.indexOf(v);if(index>=0)extras.splice(index,1);row.remove();dirty=true;renumber();update();});remove.setAttribute('aria-label','Remover consumo extra');row.append(l,remove);extras.push(v);extraWrap.append(row);renumber();}
 function renumber(){extras.forEach((v,i)=>{v.parentElement.firstChild.textContent='Consumo extra '+(i+1);});}
 for(const v of Array.isArray(values.extras)&&values.extras.length?values.extras:[0,0])addExtra(v);
 C.append(button('+ Adicionar consumo',()=>{addExtra('');dirty=true;update();}));field(C,'Taxa de serviço (%)','consumption_rate',values.consumption_rate??values.rate??13);
 for(const [letter,label,card] of [['A','Contrato',A],['B','Excedentes',B],['C','Extras',C]]){const total=el('strong','—','budget-block-total');card.append(total);const s=el('div',undefined,'budget-summary-part');s.append(el('h4',letter+' · '+label));const fields={};for(const [key,text] of [['base','Subtotal'],['fee','Taxa de serviço'],['total','Total']]){const line=el('div',undefined,'budget-line');fields[key]=el('strong','—');line.append(el('span',text),fields[key]);s.append(line);}summary.append(s);blocks.push({letter,total,fields});}
 const grand=el('div',undefined,'budget-grand'),grandValue=el('strong','—');grand.append(el('span','Total geral (A + B + C)'),grandValue);summary.append(grand);
 const msg=el('p','','budget-note');msg.setAttribute('role','status');summary.append(msg);layout.append(summary);panel.append(layout);form.append(panel);
 const read=()=>financialValues({...Object.fromEntries(FIN_KEYS.map(k=>[k,inputs[k].value])),extras:extras.map(e=>e.value)});
 function update(){try{const v=read();for(const b of blocks){const x=v[b.letter];b.total.textContent=money(x.total);for(const k of ['base','fee','total'])b.fields[k].textContent=money(x[k]);}grandValue.textContent=money(v.total);msg.textContent=!dirty&&r.id&&r.amount!==null&&r.amount!==undefined&&Math.abs(Number(r.amount)-v.total)>.005?'Total histórico preservado. Altere o orçamento somente após conferir a divergência.':dirty?'O total será atualizado ao salvar.':'Preencha ou revise os valores.';}catch(e){grandValue.textContent='—';msg.textContent=e.message;}}
 panel.addEventListener('input',()=>{dirty=true;update();});update();
 return {payload:()=>{if(!dirty)return null;return read();}};
}

async function detail(r){const existing=!!r.id,editable=r.kind!=='calendario';$('detail').classList.toggle('event-budget-dialog',r.kind==='funil');$('detail-title').textContent=existing?(r.name||'Registro'):'Novo registro';const c=$('detail-content');c.replaceChildren(el('p',scopeLabel(r.scope)+' · '+r.kind+' · '+(r.legacy_status||'Novo registro')));renderUnitClassification(c,r);const form=el('form');let budget=null;const f=el('div',undefined,'form-grid');for(const [label,key,opts] of [['Nome','name'],['Telefone','phone'],['E-mail','email'],['Data','event_date'],['Horário','event_time'],['Salão','room',ROOMS],['Turno','shift',['','Almoço','Jantar','Ambos']],['Tipo','event_type'],['Pacote','package',(root.EVENTOS_PACOTES||[]).map(x=>x.nome)],['Convidados','guests'],['Valor','amount'],['Etapa','stage',r.kind==='funil'?[...STAGES,...RECOVERY]:undefined],['Observações','notes']]){if(r.kind==='funil'&&['guests','amount'].includes(key))continue;const x=input(label,key,r[key],opts);if(!editable)x.lastChild.disabled=true;if(key==='notes')x.classList.add('wide');f.append(x);}if(!existing){const x=input('Unidade','scope',r.scope,['barra','recreio','pendente']);f.prepend(x);}form.append(f);if(r.kind==='funil') {form.classList.add('event-edit-form');budget=renderBudget(form,r);}
 if(r.kind==='funil'){
 const out=el('div');out.setAttribute('role','status');out.setAttribute('aria-live','polite');
 const check=()=>{const data=Object.fromEntries(new FormData(form));availabilityOutput(out,roomAvailability(rows,{...data,id:r.id,scope:existing?r.scope:data.scope}));};
 form.addEventListener('input',check);form.addEventListener('change',check);const details=el('details',undefined,'event-availability-toggle');details.append(el('summary','Conferir disponibilidade do salão'),out);form.append(details);check();
 }if(editable){const sb=el('button','Salvar no banco','primary');sb.type='submit';form.append(sb);form.addEventListener('submit',async e=>{e.preventDefault();sb.disabled=true;try{const data=Object.fromEntries(new FormData(form));data.amount=data.amount===''?null:data.amount;const body=existing?patchFor(data):{...patchFor(data),kind:r.kind,scope:data.scope};if(budget){delete body.guests;delete body.amount;const val=budget.payload();if(val){body.financial=val.financial;body.amount=val.total;body.guests=String(val.financial.people);}}const path='/rest/v1/ep_records'+(existing?'?id=eq.'+encodeURIComponent(r.id)+'&revision=eq.'+r.revision:'');const result=await req(path,{method:existing?'PATCH':'POST',body,headers:{Prefer:'return=representation'}});if(!result?.length)throw Error('Sem permissão ou registro alterado. Atualize antes de tentar.');$('detail').close();await refresh();notice('Registro salvo.');}catch(e){const p=el('p',e.message,'notice');form.append(p);}finally{sb.disabled=false;}});}c.append(form);if(existing){const id=r.id;c.append(el('h3','Contratos','section-gap'));renderContractDraft(c,r);renderDocuments(c,r);const history=el('div');c.append(el('h3','Histórico de alterações','section-gap'),history);req('/rest/v1/ep_history?record_id=eq.'+encodeURIComponent(id)+'&order=at.desc&limit=50').then(a=>{if(c.contains(history))history.replaceChildren(...a.map(h=>el('p',h.at+' · '+(h.action==='unit_classified'?'Unidade: '+scopeLabel(h.from_scope)+' → '+scopeLabel(h.to_scope):(h.from_stage||'')+' → '+(h.to_stage||'')))));}).catch(()=>{if(c.contains(history))history.textContent='Histórico indisponível.';});}$('detail').showModal();}
function renderContractDraft(c,r){
 if(r.kind!=='funil'||!DRAFT_STAGES.includes(r.stage))return;
 const panel=el('section',undefined,'panel contract-prep');panel.append(el('h3','Preparação do contrato'),el('p','Preparação interna vinculada à versão salva do evento. Não gera documento jurídico, não envia contrato e não aciona o DocSales.','small'));c.append(panel);
 if(!mayPrepare(r)){panel.append(el('p','Confirme a unidade para identificar o modelo candidato correto.','notice'));return;}
 const previous=drafts.filter(x=>x.record_id===r.id),current=previous.find(x=>String(x.record_revision)===String(r.revision));
 if(previous.some(x=>String(x.record_revision)!==String(r.revision)))panel.append(el('p','Há preparações de versões anteriores. Confira os dados da versão atual antes de salvar.','notice'));
 panel.append(el('p','Modelo candidato: fornecimento de alimentos e bebidas — '+scopeLabel(r.scope)+'. ID e campos oficiais do modelo ainda precisam de validação.','muted'));
 const summary=el('div',undefined,'contract-summary');
 for(const [label,val] of [['Contratante',r.name],['Contato',r.email],['Data',dateLabel(r.event_date)],['Salão',r.room],['Turno',r.shift],['Pacote',r.package],['Convidados',r.guests],['Valor',money(r.amount)]]){const item=el('div');item.append(el('span',label,'small muted'),el('strong',val||'Não informado'));summary.append(item);}panel.append(summary);
 const slot=el('div');panel.append(slot);
 function showForm(initial={}){
  if(!panel.isConnected)return;
  slot.replaceChildren();
  const form=el('form'),fields=el('div',undefined,'form-grid'),checklist=el('div',undefined,'contract-checklist');
  const labels={document_identifier:'CPF/CNPJ ou documento do contratante',billing_address:'Endereço de cobrança',signer_name:'Responsável pela assinatura',payment_terms:'Condições de pagamento'};
  for(const [key,max] of Object.entries(DRAFT_FIELDS)){const l=input(labels[key],key,initial[key]||'');l.lastChild.maxLength=max;l.lastChild.autocomplete='off';fields.append(l);}
  const renderChecklist=()=>{const items=draftChecklist(r,Object.fromEntries(new FormData(form)));checklist.replaceChildren(el('strong','Conferência preliminar · '+items.filter(x=>x[1]).length+'/'+items.length),...items.map(([label,ok])=>el('p',(ok?'✓ ':'• ')+label+' — '+(ok?'Informado':'Pendente'),ok?'check-ok':'check-missing')),el('p','Presença de campos não significa validação jurídica nem adequação ao modelo DocSales.','small'));};
  const msg=el('p','','small');msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');
  const save=el('button','Salvar preparação (sem envio)','primary');save.type='submit';
  form.append(fields,checklist,save,msg);slot.append(form);form.addEventListener('input',renderChecklist);renderChecklist();
  let draft=initial.id?initial:null;
  form.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{
   const body=preparationPayload(r,Object.fromEntries(new FormData(form)));
   const path='/rest/v1/ep_contract_drafts'+(draft?'?id=eq.'+encodeURIComponent(draft.id)+'&draft_revision=eq.'+draft.draft_revision:'');
   const result=await req(path,{method:draft?'PATCH':'POST',body:draft?body:{...body,record_id:r.id,record_revision:r.revision},headers:{Prefer:'return=representation'}});
   if(!result?.length)throw Error('Sem permissão ou preparação alterada. Reabra o evento.');
   draft=result[0];msg.textContent='Preparação salva internamente (versão '+draft.draft_revision+'). Nenhum contrato enviado.';
   await refresh();
  }catch(e){msg.textContent=e.message;}finally{save.disabled=false;}});
 }
 if(current){slot.append(el('p','Carregando preparação autorizada…','muted'));req('/rest/v1/ep_contract_drafts?id=eq.'+encodeURIComponent(current.id)+'&limit=1').then(a=>{if(a?.length)showForm(a[0]);else if(panel.isConnected)slot.textContent='Preparação indisponível.';}).catch(()=>{if(panel.isConnected)slot.textContent='Não foi possível carregar a preparação.';});}
 else showForm();
}
const MAX_PDF=10*1024*1024;
function savePdf(bytes,name){const u=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));const a=el('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
async function docSalesRequest(doc,action){
 if(!token||Date.now()>=expiry){clear();throw Error('Sessão expirada.');}
 const response=await fetch(config.url+'/functions/v1/ep-docsales-download',{method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({contractId:doc.id,eventId:doc.record_id,action}),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
 if(!response.ok){let message='DocSales indisponível ('+response.status+').';try{const data=await response.json();if(typeof data.error==='string')message=data.error;}catch{}throw Error(message);}
 if(action==='status')return response.json();
 if(!/^application\/pdf(?:;|$)/i.test(response.headers.get('content-type')||''))throw Error('Documento não é um PDF.');
 const blob=await response.blob();
 if(blob.size<8||blob.size>MAX_PDF||new TextDecoder().decode(await blob.slice(0,5).arrayBuffer())!=='%PDF-')throw Error('PDF inválido.');
 return blob;
}
function renderContractLinkRequests(section,r){
 if(!canLink||!canRequestLink(r))return;
 const pending=linkRequests.filter(x=>x.record_id===r.id);
 const panel=el('div',undefined,'card');panel.append(el('h3','Vincular documento existente'),el('p','Somente gerência geral. A conferência consulta o DocSales e exige referência exata ao evento. Não envia documentos.','small'));
 function requestCard(request){
  const item=el('div',undefined,'card'),stale=String(request.record_revision)!==String(r.revision);
  const conflict=linkRequests.some(x=>x.provider_id===request.provider_id&&x.record_id!==r.id);
  const verified=request.state==='verified';
  item.append(el('p','ID '+request.provider_id+' · '+(verified?'Vínculo confirmado':stale?'Versão anterior; conferir dados novamente':'Aguardando conferência')+(conflict&&!verified?' · ID solicitado para outro evento; revisar duplicidade':''),'notice'));
  if(!verified&&!stale){
   const status=el('p','','small');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
   const verify=button('Conferir identidade no DocSales',async()=>{
    verify.disabled=true;status.textContent='Conferindo referência do evento...';
    try{
     const result=await req('/functions/v1/ep-docsales-link',{method:'POST',body:{requestId:request.id}});
     if(result?.state!=='verified')throw Error('Vínculo não confirmado.');
     await refresh();const saved=rows.find(x=>x.id===r.id);
     if($('detail').open)$('detail').close();
     if(saved)await detail(saved);
     notice('Vínculo confirmado com o DocSales. Nenhum contrato enviado.');
    }catch(e){status.textContent=e.message;verify.disabled=false;}
   });
   item.append(verify,status);
  }
  return item;
 }
 for(const request of pending)panel.append(requestCard(request));
 const field=input('ID do documento no DocSales','provider_id','');
 const value=field.lastChild;value.maxLength=120;value.autocomplete='off';value.placeholder='ID canônico, sem URL';
 const status=el('p','','small');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const submit=button('Solicitar conferência do vínculo',async()=>{
  submit.disabled=true;
  try{
   const body=contractLinkPayload(r,value.value);
   if(linkRequests.some(x=>x.record_id===r.id&&String(x.record_revision)===String(r.revision)&&x.provider_id===body.provider_id))throw Error('Este ID já foi solicitado para esta versão.');
   const result=await req('/rest/v1/ep_contract_link_requests',{method:'POST',body,headers:{Prefer:'return=representation'}});
   if(!result?.length)throw Error('Solicitação não confirmada.');
   linkRequests.push(...result);status.textContent='Solicitação registrada. Aguardando verificação; nenhum contrato vinculado ou enviado.';value.value='';
   panel.insertBefore(requestCard(result[0]),field);
   await refresh();
  }catch(e){status.textContent=e.message;}finally{submit.disabled=false;}
 });
 panel.append(field,submit,status);section.append(panel);
}

function renderDocuments(c,r){
 if(r.kind!=='funil')return;
 c.append(button('Baixar resumo do evento (PDF)',()=>{try{savePdf(root.EP_SUMMARY.generate(r),'resumo-evento.pdf');}catch(e){notice(e.message);}}));
 c.append(el('p','Resumo interno sem validade contratual; utiliza somente os dados salvos.','small'));
 const section=el('section',undefined,'panel');
 section.append(el('h3','Contratos no DocSales'),el('p','Os contratos permanecem no DocSales. O download consulta a versão assinada diretamente na plataforma.','small'));c.append(section);
 renderContractLinkRequests(section,r);
 const docs=contracts.filter(d=>d.record_id===r.id);
 if(!docs.length){section.append(el('p','Nenhum contrato vinculado ao DocSales. Envio externo desativado nesta homologação.','muted'));return;}
 const labels={draft:'Minuta',pending:'Aguardando assinatura',signed:'Assinado',cancelled:'Cancelado',error:'Indisponível'};
 for(const doc of docs){
  const card=el('div',undefined,'card'),status=el('p','Último estado registrado: '+(labels[doc.state]||'Não informado'),'muted');
  const refreshStatus=button('Consultar assinatura',async()=>{refreshStatus.disabled=true;try{const x=await docSalesRequest(doc,'status');status.textContent='DocSales: '+(labels[x.state]||'Não informado')+(x.available?' · PDF disponível':' · PDF final indisponível');}catch(e){status.textContent=e.message;}finally{refreshStatus.disabled=false;}});
  const download=button('Baixar contrato assinado',async()=>{download.disabled=true;try{savePdf(await docSalesRequest(doc,'download'),'contrato-assinado.pdf');status.textContent='PDF recebido diretamente do DocSales.';}catch(e){status.textContent=e.message;}finally{download.disabled=false;}});
  card.append(status,refreshStatus,download);if(!doc.provider_id){refreshStatus.disabled=true;download.disabled=true;card.append(el('p','Aguardando vínculo confirmado.','small'));}
  section.append(card);
 }
}
function exportCsv(list){const keys=['kind','name','event_date','scope','room','stage','amount','phone'];const text=[keys.join(';'),...list.map(r=>keys.map(k=>csvCell(r[k])).join(';'))].join('\n');const url=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='eventos-homologacao.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
for(const t of TABS)$('nav').append(button(t,()=>{tab=t;render();}));
$('login-form').addEventListener('submit',async e=>{e.preventDefault();try{const redirect=location.origin+location.pathname;if(!isAuthOrigin(location))throw Error('A autenticação requer origem HTTPS autorizada.');await req('/auth/v1/otp?redirect_to='+encodeURIComponent(redirect),{auth:false,method:'POST',body:otpRequestBody($('email').value)});loginMsg('Se autorizado, verifique seu e-mail. Abra o link de acesso ou informe o código recebido.');$('otp-form').hidden=false;}catch{loginMsg('Não foi possível confirmar o envio. Verifique seu e-mail e tente novamente mais tarde. O acesso é restrito a contas cadastradas.');}});
$('otp-form').addEventListener('submit',async e=>{e.preventDefault();try{const x=await req('/auth/v1/verify',{auth:false,method:'POST',body:{email:$('email').value.trim(),token:$('otp').value.trim(),type:'email'}});await acceptToken(x.access_token,x.expires_in);}catch(e){clear();loginMsg(e.message);}});
$('logout').addEventListener('click',async()=>{try{await req('/auth/v1/logout',{method:'POST'});}catch{}finally{clear();loginMsg('Sessão encerrada.');}});
$('reload').addEventListener('click',()=>refresh().catch(e=>notice(e.message)));for(const id of ['scope','start','end','search'])$(id).addEventListener('input',render);
$('clear-filters').addEventListener('click',()=>{for(const id of ['scope','start','end','search'])$(id).value='';render();});
$('new').addEventListener('click',()=>detail(safeDraft(tab==='Funil'?'funil':tab==='Clientes'?'cliente':'agenda',scopes.includes('pendente')?'pendente':scopes[0]||'pendente')));
$('close').addEventListener('click',()=>$('detail').close());
const hash=new URLSearchParams(location.hash.slice(1));if(hash.has('access_token')){history.replaceState(null,'',location.pathname+location.search);acceptToken(hash.get('access_token'),hash.get('expires_in')).catch(e=>{clear();loginMsg(e.message);});}
})(typeof window==='undefined'?globalThis:window);
