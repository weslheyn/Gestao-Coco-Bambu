(function(root){
'use strict';
const STAGES=['Lead','Proposta enviada','Visita do espaço','Negociação 1','Negociação 2','Reunião de alinhamento','Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado'];
const RECOVERY=['Recuperação','Sem resposta','Cancelado','Perdido','Perdido/Cancelado','A revisar'];
const ROOMS=['Salão Leblon','Salão Jeri','Leblon + Jeri','Loja inteira'];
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
const isDemoConfig=c=>c?.demo===true&&c.url==='https://demo.invalid'&&c.key==='DEMO_ONLY';
const otpRequestBody=email=>({email:String(email).trim(),create_user:false});
const isAuthOrigin=loc=>loc.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(loc.hostname);
const dateLabel=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('/'):v||'Data a definir';

// Advisory only: no inferred unit, no booking guarantee, no destructive reconciliation.
const roomParts=room=>{
 const value=String(room||'').trim().toLocaleLowerCase('pt-BR');
 const parts={'salão leblon':['leblon'],'salão jeri':['jeri'],'leblon + jeri':['leblon','jeri'],'loja inteira':['leblon','jeri','beira'],'salão vasto':['vasto'],'salão barra':['barra'],'salão beira mar':['beira'],'varanda':['varanda'],'salão barra + beira mar + varanda':['barra','beira','varanda']};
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
  if(query.scope==='recreio'&&ROOMS.includes(query.room)&&!ROOMS.includes(r.room)){result.review++;continue;}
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
 if(values.version===2)return detailedFinancial(values);
 const f={};for(const k of FIN_KEYS){f[k]=parseFinanceNumber(values[k]);if(k.endsWith('rate')&&f[k]>100)throw Error('Taxa deve ficar entre 0 e 100%.');if(['people','extra_people'].includes(k)&&(!Number.isInteger(f[k])||f[k]>1000000))throw Error('Quantidade deve ser um número inteiro.');}
 if(!Array.isArray(values.extras)||values.extras.length>50)throw Error('Máximo de 50 consumos extras.');
 f.extras=values.extras.map(parseFinanceNumber);
 const cents=n=>BigInt(Math.round(n*100)),part=(base,rate)=>{const fee=(base*cents(rate)+5000n)/10000n;return {base:Number(base)/100,fee:Number(fee)/100,total:Number(base+fee)/100,cents:base+fee};};
 const A=part(BigInt(f.people)*cents(f.price),f.rate),B=part(BigInt(f.extra_people)*cents(f.extra_price),f.extra_rate),C=part(f.extras.reduce((s,v)=>s+cents(v),0n),f.consumption_rate);
 const sum=A.cents+B.cents+C.cents;if(sum>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Total fora do limite seguro.');
 return {financial:f,A,B,C,total:Number(sum)/100};
}
const GROUP_KEYS=['adults','children','extra_adults','extra_children'];
function detailedFinancial(values){
 const cents=n=>BigInt(Math.round(n*100));
 const part=(base,rate)=>{const fee=(base*cents(rate)+5000n)/10000n;return {base:Number(base)/100,fee:Number(fee)/100,total:Number(base+fee)/100,cents:base+fee};};
 const combine=parts=>({base:parts.reduce((a,p)=>a+Math.round(p.base*100),0)/100,fee:parts.reduce((a,p)=>a+Math.round(p.fee*100),0)/100,total:parts.reduce((a,p)=>a+Math.round(p.total*100),0)/100,cents:parts.reduce((a,p)=>a+p.cents,0n)});
 const financial={version:2}, lines={};
 const quantity=v=>{const n=parseFinanceNumber(v);if(!Number.isInteger(n)||n>1000000)throw Error('Quantidade inteira obrigatória.');return n;};
 const rate=v=>{const n=parseFinanceNumber(v);if(n>100)throw Error('Taxa fora do limite.');return n;};
 for(const key of GROUP_KEYS){const v=values[key]||{};const item={qty:quantity(v.qty),price:parseFinanceNumber(v.price),rate:rate(v.rate)};if(item.qty&&String(v.price??'').trim()==='')throw Error('Informe o valor por pessoa em todos os grupos preenchidos.');financial[key]=item;lines[key]=part(BigInt(item.qty)*cents(item.price),item.rate);}
 if(!Array.isArray(values.extras)||values.extras.length>5)throw Error('Até cinco extras.');
 const extras=values.extras.map(v=>{const description=String(v.description||'').trim();if(!description||description.length>120||!['pessoa','unidade'].includes(v.unit)||typeof v.service!=='boolean')throw Error('Descreva todos os extras e informe a forma de cobrança.');const qty=quantity(v.qty);if(!qty)throw Error('Quantidade do extra deve ser maior que zero.');if(String(v.price??'').trim()==='')throw Error('Informe o valor unitário de cada extra.');return {description,unit:v.unit,qty,price:parseFinanceNumber(v.price),service:v.service};});
 financial.extras=extras;
 const extraLines=extras.map(v=>part(BigInt(v.qty)*cents(v.price),v.service?13:0));
 const A=combine([lines.adults,lines.children]),B=combine([lines.extra_adults,lines.extra_children]),C=combine(extraLines),sum=A.cents+B.cents+C.cents;
 if(sum>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Total fora do limite seguro.');
 return {financial,A,B,C,lines,extraLines,total:Number(sum)/100,guests:GROUP_KEYS.reduce((a,k)=>a+financial[k].qty,0)};
}
const PROFILE_FIELDS=[['document_identifier','CPF/CNPJ'],['billing_address','Endereço'],['signer_name','Representante legal / responsável'],['event_end','Horário final'],['layout','Layout negociado'],['payment_terms','Condição de pagamento'],['payment_method','Meio de pagamento'],['child_age','Faixa etária infantil contratada'],['menu_starters','Entradas'],['menu_mains','Pratos principais'],['menu_desserts','Sobremesas'],['menu_drinks','Bebidas contratadas'],['menu_coffee','Mini coffee break e bebidas'],['menu_equipment','Equipamentos'],['menu_playroom','Brinquedoteca'],['menu_other','Outras inclusões']];
const MENU_KEYS=PROFILE_FIELDS.filter(([key])=>key.startsWith('menu_'));
const MENU_PRESETS={
 'Pérola':{menu_starters:'Dadinho de tapioca com geleia de pimenta\nMini Croquete de Bacalhau',menu_mains:'Camarão Praia de Olinda\nTilápia Pescador\nFilé Parmegiana (arroz com fritas)\nSaladas',menu_desserts:'Pudim de leite',menu_drinks:'Água sem gás\nÁgua com gás\nRefrigerantes Coca-Cola e Guaraná normal e zero\nCafé Nespresso com mini brigadeiro',menu_equipment:'Microfone',menu_playroom:'Cortesia',child_age:'6 a 10 anos'},
 'Mini Coffee + Buffet':{menu_starters:'1 saladinha Caesar por pessoa',menu_mains:'Cada convidado escolhe 1 opção F1:\nCamarão Internacional\nCarne de Sol\nFrango à Parmegiana\nTilápia Meunière',menu_desserts:'1 mini cocada por pessoa',menu_drinks:'Água com e sem gás\nCoca-Cola normal e zero\nGuaraná normal e zero',menu_coffee:'1 hora pela manhã e 1 hora à tarde\nPães\nOvos mexidos\nManteiga\nBolos caseiros\nSanduíches\nCafé em garrafa, leite e achocolatado\nÁgua saborizada'}
};

/* DocSales event intake: only explicitly editable event fields. Account/signatory defaults
   and bank data are not copied into this form. No outbound request is made here. */
const DOC_FIELD_GROUPS=[
 ['Serviço e montagem',['tipo_servico','duracao_do_evento','horario_inicio_da_montagem_do_evento','custo_do_salao']],
 ['Comidas',['entradas','camarao','peixes','carne_frango','carne','frango','lagosta','massas','arroz','saladas','sobremesa','buffet','buffet_infantil','coquetel','ilha_gourmet']],
 ['Bebidas, coffee e estrutura',['bebidas','coffee_break','audio_visual','brinquedoteca']],
 ['Tempos de serviço',['tempo_entrada','tempo_pratos_principais','tempo_sobremesa','tempo_coffee_break','tempo_coquetel','tempo_ilha_gourmet']],
 ['Reserva (quando aplicável)',['nome_da_reserva','data_da_reserva','horario_inicio_da_reserva','horario_fim_da_reserva','horario_inicio_da_montagem_da_reserva','responsavel']],
 ['Pagamento e valores adicionais',['faturado_ou_antecipado','data_do_faturamento','limite_de_dias_para_pagamento_antes_da_data_reservada','observacoes_sobre_o_pagamento','politica_de_pagamento_da_loja','valor_extra']],
];
const DOC_FIELD_KEYS=DOC_FIELD_GROUPS.flatMap(x=>x[1]);
const MENU_DOC_MAP={menu_starters:['entradas'],menu_mains:['camarao','peixes','carne_frango','carne','frango','lagosta','massas','arroz','saladas','buffet','buffet_infantil','coquetel','ilha_gourmet'],menu_desserts:['sobremesa'],menu_drinks:['bebidas'],menu_coffee:['coffee_break'],menu_equipment:['audio_visual'],menu_playroom:['brinquedoteca']};
const MENU_DOC_KEYS=[...new Set(Object.values(MENU_DOC_MAP).flat())];
function menuSummaryFor(target,values){
 return (MENU_DOC_MAP[target]||[]).map(k=>String(values?.[k]||'')).filter(v=>v.trim()).join('\n');
}
// A manual operational description may contain portions, timing or instructions not present
// in DocSales. Only overwrite an empty summary or one that exactly follows the old selections.
function menuSummaryChange(current,before,after){
 current=String(current||'');before=String(before||'');after=String(after||'');
 if(before===after||current===after)return {action:'unchanged',value:current};
 if(after.length>1500)return {action:'review',value:current};
 if(!current.trim()||current.trim()===before.trim())return {action:'sync',value:after};
 return {action:'review',value:current};
}
// Explicit item correspondence for the two existing reference menus, not official package defaults.
// The provider snapshot contains domains, not package-to-item assignments. Never select every option.
const MENU_REFERENCE_CHOICES={
 'Pérola':{entradas:['Dadinho de tapioca com geléia de pimenta','Mini Croquete de Bacalhau'],camarao:['Camarão Praia de Olinda','File Parmegiana (Arroz com Fritas)'],peixes:['Tilápia Pescador'],sobremesa:['Pudim de leite'],bebidas:['Água sem gás','Água com gás','Refrigerantes (coca-cola e guaraná normal e zero)','Café nespresso com mini brigadeiro'],audio_visual:['Microfone'],brinquedoteca:['Cortesia']},
 'Mini Coffee + Buffet':{saladas:['Saladinha Caesar'],camarao:['F1 Camarao Internacional','F1 Carne de Sol','F1 Frango Parmegiana','F1 Tilápia Meuniere'],sobremesa:['Mini cocada'],bebidas:['Água sem gás','Água com gás','Refrigerantes (coca-cola e guaraná normal e zero)','Café (garrafa)','Chocolate em pó'],coffee_break:['Pães','Ovos mexidos','Manteiga','Bolos caseiros','Sanduíches','Agua Saborizada']}
};
function referenceMenuSelections(catalog,pack){
 const choices=MENU_REFERENCE_CHOICES[pack]||{}, result={};
 for(const [key,items] of Object.entries(choices)){
  const field=catalog?.fields?.find(f=>f.variable===key);
  if(field?.field_type!=='lomv'||!Array.isArray(field.options))continue;
  const selected=items.map(item=>officialDomainMatch(catalog,key,item)).filter(Boolean);
  if(selected.length)result[key]=[...new Set(selected)].join('\n');
 }
 return result;
}
const menuValues=profile=>Object.fromEntries(MENU_KEYS.map(([k])=>[k,String(profile?.[k]||'')]));
const menuOfficialValues=profile=>Object.fromEntries(Object.entries(docFieldValues(profile)).filter(([k])=>MENU_DOC_KEYS.includes(k)));
function latestMenuRevision(revisions,pack,state){
 return (Array.isArray(revisions)?revisions:[]).filter(x=>x.package_name===pack&&Number.isSafeInteger(x.revision)&&x.revision>0&&(!state||x.state===state)).sort((a,b)=>b.revision-a.revision)[0]||null;
}
function effectivePackageMenu(revisions,pack){
 if(revisions===null)return null;
 const active=latestMenuRevision(revisions,pack,'active');
 if(active)return {menu:menuValues(active.menu),official:menuOfficialValues(active.docsales_fields),revision:active.revision,source:'local_active'};
 if(MENU_PRESETS[pack])return {menu:MENU_PRESETS[pack],official:null,revision:null,source:'reference'};
 return null;
}

const menuSignature=(profile,official={})=>JSON.stringify([menuValues(profile),Object.fromEntries(MENU_DOC_KEYS.map(k=>[k,String(official[k]||'')]))]);
function referenceMenuTransition(current,official,automatedSignature){
 const signature=menuSignature(current,official);
 if(signature===automatedSignature)return 'replace';
 if(MENU_KEYS.every(([k])=>!String(current?.[k]||'').trim())&&MENU_DOC_KEYS.every(k=>!String(official[k]||'').trim()))return 'replace';
 return 'review';
}

const docFieldValues=values=>Object.fromEntries(DOC_FIELD_KEYS.filter(k=>typeof values?.[k]==='string'&&values[k].length<=1500&&values[k].trim()).map(k=>[k,values[k]]));

const DOC_ACCOUNT_FIELDS=['dados_bancarios','diretor_da_loja','diretor_da_loja_2','e_mail_do_diretor_1','e_mail_do_diretor_2','e_mail_loja'];
const DOC_CANONICAL_FIELDS=['nome_do_evento','data_do_evento','horario_inicio_do_evento','horario_fim_do_evento','lay_out','quantidade_de_pessoas','tipo_cardapio','salao'];
function catalogPrice(service){return service?.active!==false&&typeof service?.price==='number'&&Number.isFinite(service.price)&&service.price>0?service.price:null;}
function catalogCoverage(catalog){
 const services=Array.isArray(catalog?.services)?catalog.services:[];
 return {services:services.length,priced:services.filter(x=>catalogPrice(x)!==null).length,fields:(catalog?.fields||[]).length,unclassified:(catalog?.fields||[]).filter(f=>![...DOC_FIELD_KEYS,...DOC_CANONICAL_FIELDS,...DOC_ACCOUNT_FIELDS].includes(f.variable)).map(f=>f.variable)};
}
function officialPaymentOptions(catalog,key){
 const raw=catalog?.[key];
 return Array.isArray(raw)?[...new Set(raw.filter(x=>typeof x==='string'||x?.active!==false).map(x=>typeof x==='string'?x:x?.name).filter(x=>typeof x==='string'&&x.trim()&&x.length<=160))]:[];
}

// The provider's payment condition is a single choice; negotiated details remain independent.
function officialPaymentCondition(catalog,profile={}){
 const options=officialPaymentOptions(catalog,'payment_conditions');
 const custom=String(profile?.docsales_fields?.faturado_ou_antecipado||'').trim();
 const detail=String(profile?.payment_terms||'').trim();
 if(custom)return options.includes(custom)&&(!options.includes(detail)||detail===custom)?custom:null;
 return options.includes(detail)?detail:null;
}
function applyPaymentCondition(profile,choice,options){
 if(!options.includes(choice))return profile;
 const old=String(profile?.payment_terms||'').trim();
 return {...profile,payment_terms:!old||options.includes(old)?choice:profile.payment_terms,docsales_fields:{...docFieldValues(profile?.docsales_fields),faturado_ou_antecipado:choice}};
}
function docFieldChecks(catalog,values){
 const known=docFieldValues(values);
 return DOC_FIELD_KEYS.filter(k=>k==='tipo_servico'||Object.hasOwn(known,k)).map(key=>{
  const f=catalog?.fields?.find(x=>x.variable===key),value=known[key]||'';
  const options=Array.isArray(f?.options)?f.options.map(String):[];
  let format=true;if(['decimal','number'].includes(f?.field_type)){try{format=Number.isFinite(parseFinanceNumber(value));}catch{format=false;}}if(key.startsWith('horario_'))format=/^([01]\d|2[0-3]):[0-5]\d$/.test(value);if(key.startsWith('data_'))format=validDate(value);const valid=!!f&&!!value.trim()&&format&&(!['lov','lomv'].includes(f?.field_type)||options.length>0)&&(!options.length||value.split('\n').every(v=>options.includes(v)))&&(f?.field_type!=='lov'||!value.includes('\n'));
  return {key,label:f?.label||key,ok:valid};
 });
}

const PAYMENT_INSTALLMENT_TYPES=['sinal','parcela','saldo','integral'];
function normalizePaymentSchedule(value){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>24)throw Error('Informe até 24 pagamentos.');
 return value.map((row,i)=>{
  if(!row||!PAYMENT_INSTALLMENT_TYPES.includes(row.type)||!validDate(row.due_date)||!Number.isSafeInteger(row.amount_cents)||row.amount_cents<=0||row.amount_cents>10000000000)throw Error('Pagamento '+(i+1)+': informe tipo, vencimento e valor positivo.');
  return {type:row.type,due_date:row.due_date,amount_cents:row.amount_cents};
 });
}
function paymentScheduleSummary(value,total){
 try{const schedule=normalizePaymentSchedule(value),scheduled=schedule.reduce((sum,x)=>sum+x.amount_cents,0),expected=typeof total==='number'&&Number.isFinite(total)&&total>=0&&Number.isSafeInteger(Math.round(total*100))?Math.round(total*100):null;
 return {schedule,scheduled,expected,difference:expected===null?null:expected-scheduled,ok:schedule.length>0&&expected!==null&&expected>0&&scheduled===expected};
 }catch(e){return {schedule:[],scheduled:0,expected:null,difference:null,ok:false,error:e.message};}
}
const profileFor=(profile={})=>({...Object.fromEntries(PROFILE_FIELDS.map(([k])=>[k,String(profile?.[k]??'')])),...(Object.keys(docFieldValues(profile?.docsales_fields)).length?{docsales_fields:docFieldValues(profile.docsales_fields)}:{}),...(profile?.payment_schedule!==undefined?{payment_schedule:normalizePaymentSchedule(profile.payment_schedule)}:{})});
function contractRows(r,v){if(!v)return [];const p=r.contract_profile||{},data=[];const per=(price,rate)=>Math.round((Math.round(price*100)*(10000+Math.round(rate*100)))/10000)/100;
 for(const [k,label] of [['adults','Adulto'],['children','Infantil'],['extra_adults','Adulto excedente'],['extra_children','Infantil excedente']]){const a=v.financial[k];if(a.qty)data.push({label:(r.package||'Pacote a definir')+' - '+label+(k.includes('children')&&p.child_age?' ('+p.child_age+')':'')+' - por pessoa',qty:a.qty,price:a.price,rate:a.rate,unitTotal:per(a.price,a.rate),total:v.lines[k].total});}
 v.financial.extras.forEach((x,i)=>data.push({label:x.description+' - por '+x.unit,qty:x.qty,price:x.price,rate:x.service?13:0,unitTotal:per(x.price,x.service?13:0),total:v.extraLines[i].total}));return data;
}
const calendarEvents=rs=>rs.filter(r=>['funil','calendario'].includes(r.kind)&&validDate(r.event_date));
function initialCalendarMonth(rs,today){
 const month=today.slice(0,7),dates=calendarEvents(rs).map(r=>r.event_date).sort();
 return dates.some(x=>x.startsWith(month))?month:(dates.find(x=>x>=today)||dates.at(-1)||today).slice(0,7);
}
const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};

// Exact package identity + event year + weekday. Never infer a different package or price.
const catalogNorm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function officialDomainMatch(catalog,key,value){
 const needle=catalogNorm(value);if(!needle)return null;
 const options=catalog?.fields?.find(f=>f.variable===key)?.options;
 if(!Array.isArray(options))return null;
 const matches=options.filter(o=>typeof o==='string'&&catalogNorm(o)===needle);
 return matches.length===1?matches[0]:null;
}
function officialRoomMatch(catalog,r){
 if(r?.scope!=='recreio'||!ROOMS.some(room=>catalogNorm(room)===catalogNorm(r.room)))return null;
 return officialDomainMatch(catalog,'salao',r.room);
}
function officialServiceFamily(catalog,pack){
 const p=catalogNorm(pack);
 if(!['perola','bronze','silver','gold','premium'].includes(p))return [];
 return (Array.isArray(catalog?.services)?catalog.services:[]).filter(s=>s.active!==false&&new RegExp('^'+p+'(?:\\s|\\(|-)').test(catalogNorm(s.name)));
}
function officialDomainCoverage(catalog,packages){
 return {rooms:ROOMS.map(name=>({name,official:officialRoomMatch(catalog,{scope:'recreio',room:name})})),packages:packages.map(name=>({name,official:officialDomainMatch(catalog,'tipo_cardapio',name),services:officialServiceFamily(catalog,name).length}))};
}
function officialCatalogMatch(catalog,r){
 const p=catalogNorm(r.package),date=r.event_date;
 if(!['perola','bronze','silver','gold','premium'].includes(p)||!validDate(date))return null;
 const weekend=[0,6].includes(new Date(date+'T00:00:00Z').getUTCDay()),year=date.slice(0,4);
 const matches=officialServiceFamily(catalog,r.package).filter(s=>{const n=catalogNorm(s.name);return n.includes(year)&&(weekend?/sab.*dom/.test(n):/seg.*sex/.test(n));});
 return matches.length===1?matches[0]:null;
}
function officialMappedFields(r,v,catalog){
 const p=r.contract_profile||{};
 return {nome_do_evento:r.event_type,data_do_evento:r.event_date,horario_inicio_do_evento:r.event_time,horario_fim_do_evento:p.event_end,lay_out:p.layout,quantidade_de_pessoas:v?.guests??r.guests,tipo_cardapio:catalog?officialDomainMatch(catalog,'tipo_cardapio',r.package):r.package,salao:catalog?officialRoomMatch(catalog,r):r.room,entradas:p.menu_starters,sobremesa:p.menu_desserts,bebidas:p.menu_drinks,coffee_break:p.menu_coffee,audio_visual:p.menu_equipment,brinquedoteca:p.menu_playroom,...docFieldValues(p.docsales_fields)};
}
// Local completeness checks only. Passing them does not authorize or simulate DocGen creation.
function officialPreparationChecks(catalog,r,v){
 const p=r.contract_profile||{},service=officialCatalogMatch(catalog,r);
 const present=x=>String(x??'').trim().length>0;
 const option=(key,value)=>officialDomainMatch(catalog,key,value)!==null;
 const time=x=>/^([01]\d|2[0-3]):[0-5]\d$/.test(String(x??'').slice(0,5));
 let financial=false;
 try{
  const lines=contractRows(r,v);
  financial=!!v&&Number.isSafeInteger(v.guests)&&v.guests>0&&Number.isFinite(v.total)&&v.total>0&&lines.length>0&&lines.every(x=>Number.isFinite(x.total))&&Math.round(lines.reduce((a,b)=>a+b.total,0)*100)===Math.round(v.total*100)&&(!(v.financial.children.qty||v.financial.extra_children.qty)||present(p.child_age));
 }catch{}
 return [
  ['contractor','Contratante, CPF/CNPJ, endereço e e-mail',present(r.name)&&present(p.document_identifier)&&present(p.billing_address)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(r.email||''))],
  ['signer','Representante legal informado',present(p.signer_name)],
  ['schedule','Nome/tipo, data e horários do evento',present(r.event_type)&&validDate(r.event_date)&&time(r.event_time)&&time(p.event_end)],
  ['room','Salão correspondente no catálogo',officialRoomMatch(catalog,r)!==null],
  ['layout','Layout informado',present(p.layout)],
  ['service','Produto oficial correspondente à data',!!service],
  ['menu','Cardápio correspondente no catálogo',option('tipo_cardapio',r.package)],
  ['finance','Orçamento conciliado, incluindo extras e faixa infantil quando aplicável',financial],
  ['payment','Condições e meio de pagamento',present(p.payment_method)&&(officialPaymentOptions(catalog,'payment_conditions').length?!!officialPaymentCondition(catalog,p):present(p.payment_terms))]
 ].map(([key,label,ok])=>({key,label,ok:!!ok}));
}
function connectionStatus(result){
 const state=result?.state;
 const labels={credential_missing:'Credencial do DocSales ainda não configurada no backend.',provider_denied:'DocSales não autorizou a consulta. Confira a credencial e as permissões.',endpoint_unavailable:'Rota de consulta indisponível no provedor.',rate_limited:'Limite de consultas atingido. Tente mais tarde.',unavailable:'Não foi possível conectar ao DocSales.',schema_unrecognized:'DocSales respondeu, mas a estrutura não foi reconhecida.'};
 if(state!=='catalog_read')return {ok:false,message:labels[state]||'Não foi possível confirmar a conexão.',counts:[]};
 const categories=[['models','Modelos'],['products','Serviços/produtos'],['fields','Campos'],['payment','Meios/condições'],['signers','Tipos de assinatura']];
 const counts=categories.flatMap(([key,label])=>{const c=result.categories?.[key];return c?.recognized===true&&Number.isSafeInteger(c.count)&&c.count>=0?[{label,count:c.count}]:[];});
 if(!counts.length)return {ok:false,message:'DocSales respondeu, mas nenhuma categoria foi reconhecida.',counts:[]};
 return {ok:true,message:'Consulta de leitura autenticada confirmada. Nenhum contrato foi criado ou enviado.',counts};
}
if(typeof module!=='undefined'&&module.exports){module.exports={STAGES,RECOVERY,TABS,filterRows,calc,csvCell,patchFor,safeDraft,isDemoConfig,otpRequestBody,isAuthOrigin,dateLabel,roomAvailability,roomParts,shiftParts,validDate,detailedFinancial,contractRows,profileFor,MENU_PRESETS,canRequestLink,contractLinkPayload,modelIntent,mayPrepare,preparationPayload,draftChecklist,parseFinanceNumber,financialValues,calendarEvents,initialCalendarMonth,officialCatalogMatch,officialMappedFields,officialPreparationChecks,docFieldValues,docFieldChecks,catalogPrice,catalogCoverage,officialPaymentOptions,officialPaymentCondition,applyPaymentCondition,normalizePaymentSchedule,paymentScheduleSummary,officialDomainMatch,officialRoomMatch,officialDomainCoverage,connectionStatus,referenceMenuSelections,menuSignature,referenceMenuTransition,latestMenuRevision,effectivePackageMenu,menuOfficialValues,menuSummaryFor,menuSummaryChange};return;}
const $=id=>document.getElementById(id), config=root.EP_CONFIG;
let calendarMonth='',calendarDay='',calendarShowList=false,calendarAvailability=false;
let token='', rows=[], serviceOrders=[], legacyFinancials=[], links=[], contracts=[], drafts=[], linkRequests=[], canLink=false, tab='Dashboard', requestEpoch=0, expiry=0, scopes=[];
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e;};
const button=(label,fn,cls)=>{const e=el('button',label,cls);e.type='button';e.addEventListener('click',fn);return e;};
function notice(t){$('notice').textContent=t;}
function loginMsg(t){$('login-msg').textContent=t;}
function clear(){calendarMonth='';calendarDay='';requestEpoch++;token='';expiry=0;rows=[];serviceOrders=[];legacyFinancials=[];links=[];contracts=[];drafts=[];linkRequests=[];canLink=false;scopes=[];$('content').replaceChildren();$('detail-content').replaceChildren();if($('detail').open)$('detail').close();$('app').hidden=true;$('logout').hidden=true;$('login').hidden=false;}
async function req(path,{method='GET',body,auth=true,headers={}}={}){
 if(!path.startsWith('/')||path.startsWith('//'))throw Error('Caminho inválido');
 if(auth&&(!token||Date.now()>=expiry)){clear();throw Error('Sessão expirada. Entre novamente.');}
 const h={apikey:config.key,...headers};if(auth)h.Authorization='Bearer '+token;if(body!==undefined)h['Content-Type']='application/json';
 const res=await fetch(config.url+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
 if(!res.ok){if(res.status===401&&auth)clear();if(path==='/functions/v1/ep-docsales-link'){try{const data=await res.json();if(typeof data.error==='string'&&data.error.length<=240)throw Error(data.error);}catch(e){if(e instanceof Error&&e.name!=='SyntaxError')throw e;}}throw Error('Não foi possível concluir ('+res.status+'). Confira acesso ou tente novamente.');}
 const t=await res.text();return t?JSON.parse(t):null;
}
async function all(table,order='id',columns='*'){let out=[];for(let from=0;;from+=250){const page=await req('/rest/v1/'+table+'?select='+columns+'&order='+order+'&limit=250&offset='+from);out.push(...page);if(page.length<250)return out;if(out.length>20000)throw Error('Limite de consulta atingido');}}
const packageMenuColumns='package_name,revision,state,menu,docsales_fields,created_at';
const loadPackageMenus=()=>all('ep_package_menu_revisions','package_name.asc,revision.desc',packageMenuColumns);
async function refresh(){
 const epoch=++requestEpoch;notice('Consultando dados autorizados…');
 const [a,b,c,d,permission,legacy,orders]=await Promise.all([all('ep_records'),all('ep_links'),all('ep_contracts'),all('ep_contract_drafts','id','id,record_id,record_revision,model_intent,draft_revision,state'),req('/rest/v1/rpc/ep_can_request_contract_link',{method:'POST',body:{}}),all('ep_financial_legacy','record_id'),all('ep_service_orders','id')]);
 const requests=permission===true?await all('ep_contract_link_requests'):[];
 if(epoch!==requestEpoch||!token)return;
 rows=a;serviceOrders=orders;legacyFinancials=legacy;links=b;contracts=c;drafts=d;canLink=permission===true;linkRequests=requests;scopes=[...new Set(rows.map(r=>r.scope))];
 notice(rows.length?'Dados atualizados.':'Nenhum registro autorizado. Solicite acesso à gerência.');
 render();
}
async function acceptToken(t,seconds){if(!t)throw Error('Link de acesso inválido');token=t;expiry=Date.now()+Math.max(1,Number(seconds)||3600)*1000;await req('/auth/v1/user');$('login').hidden=true;$('app').hidden=false;$('logout').hidden=false;$('scope').value='recreio';await refresh();}
function selected(){return filterRows(rows,{scope:$('scope').value,start:$('start').value,end:$('end').value,search:$('search').value.trim()});}
function grid(items,style=''){const wrap=el('div',undefined,'metrics'+(style?' '+style:''));for(const [label,val] of items){const a=el('div',undefined,'metric');a.append(el('span',label,'muted'),el('strong',val));wrap.append(a);}return wrap;}
function table(data,cols,action){const wrap=el('div',undefined,'scroll'),t=el('table'),head=el('thead'),tr=el('tr');for(const [label] of cols)tr.append(el('th',label));if(action)tr.append(el('th','Ação'));head.append(tr);t.append(head);const body=el('tbody');for(const row of data){const line=el('tr');for(const [,get] of cols)line.append(el('td',get(row)??'—'));if(action){const td=el('td');td.append(button('Abrir',()=>action(row)));line.append(td);}body.append(line);}t.append(body);wrap.append(t);if(!data.length)wrap.append(el('p','Nenhum registro neste filtro.','notice'));return wrap;}
const eventCols=[['Data',r=>r.event_date],['Cliente',r=>r.name],['Unidade',r=>scopeLabel(r.scope)],['Salão',r=>r.room],['Status',r=>r.stage||r.legacy_status],['Valor',r=>money(r.amount)]];
function render(){const box=$('content');box.replaceChildren();$('title').textContent=tab;$('subtitle').textContent=isDemoConfig(config)?'Demonstração · '+rows.length+' registros fictícios':'Ambiente isolado · '+rows.length+' registros autorizados';for(const b of $('nav').children){const active=b.textContent===tab;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}$('new').hidden=!['Funil','Clientes','Agenda'].includes(tab);for(const id of ['start','end'])$(id).parentElement.hidden=tab==='Calendário';const list=tab==='Calendário'?filterRows(rows,{scope:$('scope').value,search:$('search').value.trim()}):selected(),f=list.filter(r=>r.kind==='funil');switch(tab){
 case 'Dashboard':{const m=calc(list);box.append(grid([['Oportunidades',m.opportunities],['Fechados / realizados',m.closed],['Valor dos fechados',money(m.confirmedValue)],['Previsão ponderada (estimativa)',money(m.forecast)],['Calendário legado',m.calendar],['Clientes',m.clients]]),el('p','Indicadores financeiros calculados somente no funil; calendário legado não é somado. Valores ausentes não são presumidos.'),el('h2','Etapas do funil'),grid(STAGES.map(s=>[s,f.filter(r=>r.stage===s).length]),'stage-metrics'));break;}
 case 'Funil':{const board=el('div',undefined,'board');for(const s of STAGES){const lane=el('section',undefined,'lane'),cards=f.filter(r=>r.stage===s);const head=el('div',undefined,'lane-head');head.append(el('h3',s),el('span',cards.length,'lane-count'));lane.append(head);lane.addEventListener('dragover',e=>e.preventDefault());lane.addEventListener('drop',e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain');const r=rows.find(x=>x.id===id&&x.kind==='funil');if(r&&r.stage!==s)moveStage(r,s);});for(const r of cards){const card=el('div',undefined,'card event-card');card.draggable=true;card.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',r.id);e.dataTransfer.effectAllowed='move';});card.append(el('span',scopeLabel(r.scope),'event-unit'),el('strong',r.name||'Sem nome','event-name'),el('span',r.room||'Salão a definir','event-room'),el('p',[dateLabel(r.event_date),r.event_time,r.shift].filter(Boolean).join(' · '),'event-meta'),el('p',r.guests?r.guests+' convidados':'Convidados a definir','event-meta'),el('strong',money(r.amount),'event-value'),button('Detalhes / movimentar',()=>detail(r)));lane.append(card);}board.append(lane);}box.append(board);break;}
 case 'Calendário':box.append(calendarView(list));break;
 case 'Vendas':box.append(table(f.filter(r=>['Fechado','Realizado','Contrato enviado','Assinatura cliente','Assinatura diretoria'].includes(r.stage)),eventCols,detail));break;
 case 'Recuperação':box.append(table(f.filter(r=>RECOVERY.includes(r.stage)),eventCols,detail));break;
 case 'Clientes':box.append(table(list.filter(r=>r.kind==='cliente'),[['Nome',r=>r.name],['Telefone',r=>r.phone],['E-mail',r=>r.email],['Data desejada',r=>r.event_date]],detail),el('h2','Conciliação de registros','section-gap'));renderLinks(box);break;
 case 'Pacotes':renderOfficialPackages(box);break;
 case 'Agenda':box.append(table(list.filter(r=>r.kind==='agenda'),[['Data',r=>r.event_date],['Horário',r=>r.event_time],['Atividade',r=>r.name],['Status',r=>r.stage]],detail));break;
 case 'Relatórios':box.append(el('p','Exportação autenticada dos registros filtrados. Funil e calendário são identificados separadamente.'),button('Baixar CSV do filtro',()=>exportCsv(list),'primary'),table(list,eventCols,detail));break;
}}

function renderConnectionCheck(host){
 const panel=el('section',undefined,'panel'),out=el('div');out.setAttribute('role','status');out.setAttribute('aria-live','polite');
 panel.append(el('h3','Conexão DocSales'),el('p','Verifica somente a leitura do cadastro pelo backend. Não atualiza o catálogo salvo nem autoriza emissão.','small muted'),out);
 const check=button('Testar conexão com DocSales',async()=>{
  if(isDemoConfig(config)){out.replaceChildren(el('p','Não disponível na demonstração sem dados reais.','notice'));return;}
  check.disabled=true;out.replaceChildren(el('p','Consultando o DocSales…','small'));
  try{const v=connectionStatus(await req('/functions/v1/ep-docsales-catalog',{method:'POST',body:{}}));out.replaceChildren(el('p',v.message,v.ok?'small':'notice'));for(const item of v.counts)out.append(el('p',item.label+': '+item.count,'small'));}
  catch{out.replaceChildren(el('p','Não foi possível verificar a conexão com a sessão atual.','notice'));}
  finally{check.disabled=false;}
 });
 panel.append(check);host.append(panel);
}
function renderPackageMenuCenter(box){
 const panel=el('section',undefined,'panel'),body=el('div'),status=el('p','','small muted');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 panel.append(el('h2','Cardápios dos pacotes · Recreio'),status,body);box.append(panel);
 let revisions=[],chosen='';
 async function load(){
  status.textContent='Consultando revisões…';
  try{revisions=await loadPackageMenus();status.textContent='Cardápios ativos são copiados somente ao selecionar um pacote no evento. Eventos salvos não são atualizados retroativamente.';draw();}
  catch{body.replaceChildren(el('p','Central indisponível. Nenhum cardápio foi alterado.','notice'));status.textContent='Não foi possível consultar as revisões.';}
 }
 function draw(){
  body.replaceChildren();const cards=el('div',undefined,'packages');
  for(const p of root.EVENTOS_PACOTES||[]){
   const active=latestMenuRevision(revisions,p.nome,'active'),latest=latestMenuRevision(revisions,p.nome),card=el('article',undefined,'card');
   card.append(el('h3',p.nome),el('p',active?'Ativo · revisão '+active.revision:MENU_PRESETS[p.nome]?'Referência disponível · não ativada':'Sem configuração ativa','badge'));
   if(latest?.state==='draft')card.append(el('p','Rascunho · revisão '+latest.revision,'small muted'));
   card.append(button(canLink?'Configurar cardápio':'Ver cardápio',()=>{chosen=p.nome;draw();}));cards.append(card);
  }
  body.append(cards);
  if(!chosen)return;
  const active=latestMenuRevision(revisions,chosen,'active'),latest=latestMenuRevision(revisions,chosen),selected=latest||active,reference=MENU_PRESETS[chosen];
  const editor=el('section',undefined,'panel'),form=el('div',undefined,'form-grid'),fields={};
  editor.append(el('h3',chosen),el('p',selected?'Editando a partir da revisão '+selected.revision:reference?'Referência inicial: confira antes de ativar.':'Nenhuma composição verificada. Preencha os itens negociáveis do Recreio.','notice'));
  for(const [key,label] of MENU_KEYS){const l=el('label',label),t=el('textarea');t.maxLength=1500;t.rows=3;t.value=selected?.menu?.[key]??reference?.[key]??'';t.readOnly=!canLink;fields[key]=t;l.append(t);form.append(l);}
  editor.append(form);
  if(canLink){
   const catalogPromise=req('/rest/v1/ep_docsales_catalog?select=catalog&id=eq.recreio');
   const official=renderDocFieldIntake(editor,{scope:'recreio',contract_profile:{docsales_fields:selected?.docsales_fields||{}}},fields,catalogPromise,true);
   if(!selected&&reference)official.replaceMenu(chosen);
   const verify=el('input');verify.type='checkbox';const confirm=el('label',undefined,'extra-check');confirm.append(verify,el('span','Conferi a composição do Recreio e autorizo esta revisão para os próximos eventos.'));
   const feedback=el('p','','notice');feedback.setAttribute('role','status');
   const saveDraft=button('Salvar rascunho',()=>save('draft')),activate=button('Ativar para novos eventos',()=>save('active'),'primary');
   activate.disabled=true;verify.addEventListener('change',()=>{activate.disabled=!verify.checked;});
   async function save(state){
    if(state==='active'&&!verify.checked)return;
    if(official.hasPending()){feedback.textContent='Resolva as divergências de cardápio antes de salvar a revisão.';return;}
    const revision=(latest?.revision||0)+1,menu=Object.fromEntries(MENU_KEYS.map(([key])=>[key,fields[key].value]));
    if(state==='active'&&!['menu_starters','menu_mains','menu_desserts','menu_drinks','menu_coffee'].some(k=>menu[k].trim())){feedback.textContent='Informe alimentos ou bebidas antes de ativar.';return;}
    saveDraft.disabled=true;activate.disabled=true;verify.disabled=true;
    try{
     const result=await req('/rest/v1/ep_package_menu_revisions?select='+packageMenuColumns,{method:'POST',body:{package_name:chosen,revision,state,menu,docsales_fields:menuOfficialValues(official.read())},headers:{Prefer:'return=representation'}});
     if(!result?.length)throw Error('Não foi possível registrar a revisão.');
     revisions.push(result[0]);draw();status.textContent=state==='active'?'Revisão '+revision+' ativada para novos eventos.':'Rascunho '+revision+' salvo, sem alterar o cardápio ativo.';
    }catch(e){feedback.textContent='Não foi possível salvar. Atualize a central se outra revisão foi criada. '+e.message;}
    finally{saveDraft.disabled=false;activate.disabled=!verify.checked;verify.disabled=false;}
   }
   editor.append(confirm,saveDraft,activate,feedback);
  }
  const history=el('details',undefined,'profile-section');history.append(el('summary','Histórico de revisões'));
  const entries=revisions.filter(x=>x.package_name===chosen).sort((a,b)=>b.revision-a.revision);
  for(const entry of entries){const item=el('details',undefined,'card');item.append(el('summary','Revisão '+entry.revision+' · '+(entry.state==='active'?'Ativada':'Rascunho')+' · '+new Date(entry.created_at).toLocaleString('pt-BR')));for(const [key,label] of MENU_KEYS)if(entry.menu?.[key])item.append(el('strong',label),el('p',entry.menu[key],'small'));history.append(item);}
  if(!entries.length)history.append(el('p','Ainda sem revisões.','small muted'));
  editor.append(history);body.append(editor);
 }
 panel.append(button('Atualizar cardápios',load));void load();
}
function renderOfficialPackages(box){
 renderPackageMenuCenter(box);
 const panel=el('section',undefined,'panel'),out=el('div');
 panel.append(el('h2','Catálogo DocSales · Recreio'),el('p','Fonte: último catálogo autorizado. Os preços existentes nos eventos não são alterados.','small muted'),out);
 const legacy=el('details',undefined,'profile-section');legacy.append(el('summary','12 pacotes locais preservados · referência histórica'));
 const g=el('div',undefined,'packages');
 for(const p of root.EVENTOS_PACOTES||[]){const c=el('article',undefined,'card');c.append(el('h3',p.nome),el('p',p.servico+' · '+p.duracao+' · mínimo '+p.minPessoas),el('p','Preço comercial não confirmado neste catálogo.','small muted'));g.append(c);}
 legacy.append(g);box.append(panel,legacy);
 if(!canLink){out.append(el('p','Catálogo restrito à gerência autorizada.','notice'));return;}
 renderConnectionCheck(panel);
 const load=async()=>{out.replaceChildren(el('p','Consultando catálogo registrado…'));
  try{const data=(await req('/rest/v1/ep_docsales_catalog?select=captured_at,catalog&id=eq.recreio'))?.[0];
   if(!data||!Array.isArray(data.catalog?.services)){out.replaceChildren(el('p','Catálogo indisponível. Nenhum valor antigo será usado automaticamente.','notice'));return;}
   const c=data.catalog,coverage=catalogCoverage(c);out.replaceChildren(el('p',coverage.services+' serviços · '+coverage.priced+' com preço informado · '+(coverage.services-coverage.priced)+' sem preço · consulta '+new Date(data.captured_at).toLocaleString('pt-BR'),'small muted'));
   out.append(table(c.services,[['Produto / serviço',x=>x.name],['Preço informado',x=>catalogPrice(x)===null?'Pendente no catálogo':money(catalogPrice(x))],['Origem',()=>isDemoConfig(config)?'Fictício':'DocSales — catálogo registrado']]));
   const matrix=officialDomainCoverage(c,(root.EVENTOS_PACOTES||[]).map(p=>p.nome));out.append(el('h3','Correspondência dos espaços atuais'),table(matrix.rooms,[['Salão no Eventos',x=>x.name],['Opção no DocSales',x=>x.official||'Sem correspondência']],null),el('h3','Correspondência dos pacotes locais'),table(matrix.packages,[['Pacote local',x=>x.name],['Cardápio oficial',x=>x.official||'Sem correspondência'],['Variações comerciais',x=>x.services?String(x.services):'Sem serviço oficial confirmado']],null));
   out.append(el('p','Preço unitário e incidência de serviço exigem conferência antes de usar. Pacotes locais sem correspondência permanecem pendentes.','notice'));
  }catch{out.replaceChildren(el('p','Não foi possível consultar o catálogo.','notice'));}
 };panel.append(button('Consultar catálogo registrado',load));void load();
}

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
 const actions=el('div',undefined,'calendar-actions');actions.append(button('Novo evento',()=>detail({...safeDraft('funil','recreio'),event_date:calendarDay||today}),'primary'),button('Disponibilidade',()=>{calendarAvailability=!calendarAvailability;render();}),button(calendarShowList?'Ocultar lista':'Lista do mês',()=>{calendarShowList=!calendarShowList;render();}));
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
   chip.append(el('strong',r.event_type||r.name||'Evento sem nome'),el('span',r.name||'Contratante a definir','calendar-event-meta'),el('span',[r.event_time,r.room||'Salão a definir',r.guests?r.guests+' convidados':''].filter(Boolean).join(' · '),'calendar-event-meta'));if(r.phone)chip.append(el('span',r.phone,'calendar-event-meta'));
   chip.title=[r.name,r.stage||r.legacy_status,r.room,r.event_time].filter(Boolean).join(' · ');day.append(chip);if(r.kind==='funil'){const os=latestOS(r.id);if(os){const stale=String(os.record_revision)!==String(r.revision);day.append(button(stale?'Revisar O.S.':'O.S.',()=>{if(stale)return detail(r,3);try{downloadOS(os);}catch(e){notice(e.message);}},'calendar-download'));}else if(r.scope==='recreio')day.append(button('Criar O.S.',()=>detail(r,3),'calendar-download'));}const doc=contracts.find(d=>d.record_id===r.id&&d.state==='signed'&&d.provider_id);if(doc)day.append(button('Contrato',async()=>{try{savePdf(await docSalesRequest(doc,'download'),'contrato-assinado.pdf');}catch(e){notice(e.message);}},'calendar-download'));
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

function renderBudget(form,r,onUpdate=()=>{}){
 const prior=r.financial||legacyFinancials.find(x=>x.record_id===r.id)?.financial||null;
 const historic=!!r.id&&(!prior||prior.version!==2);
 const empty=(qty=0,price='',rate=13)=>({qty,price,rate});
 const historicExtras=prior&&Array.isArray(prior.extras)?prior.extras.filter(v=>Number(v)!==0):[];
 const values=prior?.version===2?prior:{version:2,adults:empty(prior?.people??r.guests??0,prior?.price??'',prior?.rate??13),children:empty(),extra_adults:empty(prior?.extra_people??0,prior?.extra_price??'',prior?.extra_rate??13),extra_children:empty(),extras:historicExtras.slice(0,5).map(v=>({description:'',qty:1,unit:'unidade',price:v,service:prior?.consumption_rate===13}))};
 let dirty=!r.id;
 const panel=el('section',undefined,'budget-panel'),title=el('div',undefined,'budget-title'),layout=el('div',undefined,'budget-grid');
 title.append(el('h2','Orçamento do evento'),el('span',r.amount==null?'Sem valor registrado':'Valor registrado: '+money(r.amount),'budget-current'));panel.append(title);
 let confirm;
 if(historic){const label=el('label',' Conferi a classificação de adultos, crianças e extras do orçamento anterior.','legacy-confirm');confirm=el('input');confirm.type='checkbox';label.prepend(confirm);panel.append(el('p','Histórico preservado: os números antigos não distinguem adultos e crianças. Confira antes de alterar; os valores não serão modificados se você não editar o orçamento.','notice'),label);if(historicExtras.length>5||historicExtras.some(v=>typeof v==='object')||(historicExtras.length&&![0,13].includes(Number(prior?.consumption_rate))))panel.append(el('p','Extras legados com formato ou taxa diferente: revisão manual necessária para preservar os valores.','notice'));}
 const groups={},extras=[],blocks=[],summary=el('section',undefined,'budget-summary');summary.append(el('h3','Resumo financeiro'));
 function section(letter,title){const p=el('section',undefined,'budget-card');const h=el('h3');h.append(el('span',letter,'budget-letter'),el('span',title));p.append(h);layout.append(p);return p;}
 function group(card,key,label){const box=el('div',undefined,'budget-person');box.append(el('h4',label));const fields={};for(const [k,name] of [['qty','Quantidade'],['price','Valor por pessoa (sem taxa)'],['rate','Taxa de serviço (%)']]){const l=input(name,'fin_'+key+'_'+k,values[key][k]);l.lastChild.inputMode=k==='qty'?'numeric':'decimal';fields[k]=l.lastChild;box.append(l);}fields.total=el('strong','—');box.append(fields.total);groups[key]=fields;card.append(box);}
 const A=section('A','Contrato base');group(A,'adults','Adultos');group(A,'children','Crianças');
 const quote=el('p','Selecione pacote e data para consultar preço do DocSales.','small muted'),applyPrice=button('Aplicar preço consultado como valor sem taxa',()=>{const current=[form.elements.package?.value,form.elements.event_date?.value].join('|');if(!reference||current!==reference.key){quote.textContent='Consulte novamente o preço para este pacote e data.';return;}groups.adults.price.value=reference.price;dirty=true;update();quote.textContent='Valor de referência aplicado à linha de adulto. Confira se o preço de origem é sem taxa; a taxa e as demais linhas permanecem inalteradas.';});
 let reference=null;applyPrice.disabled=true;
 const consultPrice=button('Consultar preço DocSales',async()=>{reference=null;applyPrice.disabled=true;const packageName=form.elements.package?.value,date=form.elements.event_date?.value,key=[packageName,date].join('|');if(!packageName||!validDate(date)){quote.textContent='Selecione pacote e data válida.';return;}if(!canLink||r.scope!=='recreio'){quote.textContent='Catálogo autorizado indisponível.';return;}consultPrice.disabled=true;quote.textContent='Consultando…';try{const snapshot=(await req('/rest/v1/ep_docsales_catalog?select=captured_at,catalog&id=eq.recreio'))?.[0];const match=officialCatalogMatch(snapshot?.catalog,{package:packageName,event_date:date});const price=catalogPrice(match);if([form.elements.package?.value,form.elements.event_date?.value].join('|')!==key)return;if(!match){quote.textContent='Sem produto correspondente confirmado. Preencha apenas valor comercial autorizado.';return;}if(price===null){quote.textContent=match.name+' · preço ausente no catálogo. Não será usado valor antigo.';return;}reference={key,price};quote.textContent=match.name+' · '+money(price)+' · confira se o preço é por adulto e sem taxa antes de aplicar.';applyPrice.disabled=false;}catch{quote.textContent='Consulta indisponível; orçamento preservado.';}finally{consultPrice.disabled=false;}});
 for(const key of ['package','event_date'])form.elements[key]?.addEventListener('change',()=>{reference=null;applyPrice.disabled=true;quote.textContent='Pacote ou data alterado. Consulte novamente o preço.';});
 A.append(consultPrice,quote,applyPrice);
 const B=section('B','Pessoas excedentes');group(B,'extra_adults','Adultos excedentes');group(B,'extra_children','Crianças excedentes');
 const C=section('C','Consumos extras'),extraWrap=el('div',undefined,'budget-extras');C.append(extraWrap);
 const add=button('+ Adicionar extra',()=>{addExtra({description:'',unit:'pessoa',qty:1,price:'',service:true},true);dirty=true;update();});
 function addExtra(value,open=false){if(extras.length>=5)return;const row=el('details',undefined,'extra-accordion');row.open=open;const head=el('summary','Novo extra');row.append(head);const e={row,head};for(const [key,label,opts] of [['description','Descrição do produto'],['unit','Forma de cobrança',['pessoa','unidade']],['qty','Quantidade'],['price','Valor unitário sem taxa']]){const l=input(label,'fin_extra_'+key,value[key],opts);e[key]=l.lastChild;if(key==='description')e[key].maxLength=120;row.append(l);}const label=el('label',' Cobrar taxa de serviço de 13%','extra-check');e.service=el('input');e.service.type='checkbox';e.service.checked=value.service;label.prepend(e.service);row.append(label,button('Excluir extra',()=>{extras.splice(extras.indexOf(e),1);row.remove();dirty=true;update();}));extras.push(e);extraWrap.append(row);}
 for(const v of values.extras)addExtra(v);
 C.append(add);
 for(const [letter,label,card] of [['A','Contrato',A],['B','Excedentes',B],['C','Extras',C]]){const total=el('strong','—','budget-block-total');card.append(total);const s=el('div',undefined,'budget-summary-part');s.append(el('h4',letter+' · '+label));const fields={};for(const [key,text] of [['base','Subtotal'],['fee','Taxa de serviço'],['total','Total']]){const line=el('div',undefined,'budget-line');fields[key]=el('strong','—');line.append(el('span',text),fields[key]);s.append(line);}summary.append(s);blocks.push({letter,total,fields});}
 const grand=el('div',undefined,'budget-grand'),grandValue=el('strong','—'),guestCount=el('span','');grand.append(el('span','Total geral (A + B + C)'),grandValue,guestCount);summary.append(grand);
 const msg=el('p','','budget-note');msg.setAttribute('role','status');summary.append(msg);layout.append(summary);panel.append(layout);form.append(panel);
 const read=()=>detailedFinancial({version:2,...Object.fromEntries(GROUP_KEYS.map(k=>[k,Object.fromEntries(['qty','price','rate'].map(x=>[x,groups[k][x].value]))])),extras:extras.map(e=>({description:e.description.value,unit:e.unit.value,qty:e.qty.value,price:e.price.value,service:e.service.checked}))});
 function update(){add.disabled=extras.length>=5;for(const e of extras)e.head.textContent=(e.description.value||'Novo extra')+' · '+(e.qty.value||'0')+' '+e.unit.value;try{const v=read();for(const k of GROUP_KEYS)groups[k].total.textContent=money(v.lines[k].total);extras.forEach((e,i)=>e.head.textContent+=' · '+money(v.extraLines[i].total));for(const b of blocks){const x=v[b.letter];b.total.textContent=money(x.total);for(const k of ['base','fee','total'])b.fields[k].textContent=money(x[k]);}grandValue.textContent=money(v.total);guestCount.textContent=v.guests+' convidados';msg.textContent=dirty?'O total será atualizado ao salvar.':'Confira os valores.';}catch(e){grandValue.textContent='—';guestCount.textContent='';msg.textContent=e.message;}onUpdate();}
 panel.addEventListener('input',e=>{if(e.target!==confirm)dirty=true;update();});update();
 return {preview:()=>{if(!dirty&&historic)return null;return read();},payload:()=>{if(!dirty)return null;if(historic&&(!confirm.checked||historicExtras.length>5||historicExtras.some(v=>typeof v==='object')||(historicExtras.length&&![0,13].includes(Number(prior?.consumption_rate)))))throw Error('Confirme a classificação ou revise os extras históricos antes de alterar o orçamento.');return read();}};
}


function renderDocFieldIntake(host,r,fields,catalogPromise,menuOnly=false){
 const values=docFieldValues(r.contract_profile?.docsales_fields),syncs={},conflicts=new Set();let data=null,queuedMenu=null;
 const conflictNote=el('p','','notice'),keepDescriptions=button('Manter descrições operacionais personalizadas',()=>{conflicts.clear();showConflicts();});
 function showConflicts(){conflictNote.hidden=!conflicts.size;keepDescriptions.hidden=!conflicts.size;conflictNote.textContent=conflicts.size?'Seleções alteradas em '+[...conflicts].map(k=>MENU_KEYS.find(([key])=>key===k)?.[1]||k).join(', ')+'. Confirme se deseja atualizar ou manter as descrições da O.S. e da prévia interna.':'';}
 function syncMenuChange(key,before){
  const target=Object.keys(MENU_DOC_MAP).find(k=>MENU_DOC_MAP[k].includes(key));
  if(!target||!fields[target])return;
  const next=menuSummaryChange(fields[target].value,before,menuSummaryFor(target,values));
  if(next.action==='sync'){fields[target].value=next.value;conflicts.delete(target);}
  if(next.action==='review')conflicts.add(target);
  if(fields[target].value===menuSummaryFor(target,values))conflicts.delete(target);
  showConflicts();
 }
 function menuBefore(key){const target=Object.keys(MENU_DOC_MAP).find(k=>MENU_DOC_MAP[k].includes(key));return target?menuSummaryFor(target,values):'';}
 const replaceMenu=(pack,explicit=null)=>{queuedMenu={pack,explicit};conflicts.clear();showConflicts();for(const key of MENU_DOC_KEYS)delete values[key];if(explicit!==null)Object.assign(values,menuOfficialValues(explicit));else if(data)Object.assign(values,referenceMenuSelections(data,pack));for(const key of MENU_DOC_KEYS)syncs[key]?.();};
 const sec=el('details',undefined,'wide profile-section');sec.append(el('summary',menuOnly?'Seleções oficiais de alimentos, bebidas e estrutura':'Campos oficiais do DocSales · cardápio, serviço e pagamento'));
 const message=el('p','Consultando catálogo autorizado…','small');sec.append(message);host.append(sec);
 const read=()=>({...values});const hasPending=()=>conflicts.size>0;showConflicts();
 if(!canLink||r.scope!=='recreio'){message.textContent='Catálogo disponível à gerência da operação Recreio.';return {read,replaceMenu,hasPending};}
 catalogPromise.then(result=>{
  data=result?.[0]?.catalog;
  if(!Array.isArray(data?.fields)){message.textContent='Catálogo indisponível. Os dados salvos foram preservados.';return;}
  if(queuedMenu!==null)replaceMenu(queuedMenu.pack,queuedMenu.explicit);
  message.textContent='Selecione os itens efetivamente contratados. As opções são da conta DocSales registrada nesta sessão; nenhuma seleção envia o contrato.';
  for(const [title,keys] of DOC_FIELD_GROUPS){
   if(menuOnly&&!keys.some(k=>MENU_DOC_KEYS.includes(k)))continue;
   const group=el('details',undefined,'os-section');group.append(el('summary',title));
   if(title==='Serviço e montagem')group.open=true;
   const grid=el('div',undefined,'form-grid');
   for(const key of keys){
    if(menuOnly&&!MENU_DOC_KEYS.includes(key))continue;
    if(key==='faturado_ou_antecipado'&&officialPaymentOptions(data,'payment_conditions').length)continue;
    const field=data.fields.find(x=>x.variable===key);if(!field)continue;
    const options=Array.isArray(field.options)?[...new Set(field.options.map(String))]:[];
    const label=(field.label||key)+(['valor_extra','custo_do_salao'].includes(key)?' (campo DocSales; não altera orçamento)':'');const prior=values[key]||'';
    if(field.field_type==='lomv'&&options.length){
     const outer=el('details',undefined,'profile-section');const summary=el('summary',label);outer.append(summary);
     const selected=new Set(prior?prior.split('\n'):[]);const list=el('div'),checks=[];
     const update=()=>{values[key]=[...selected].join('\n');summary.textContent=label+' ('+selected.size+')';};
     for(const opt of [...new Set([...options,...selected])]){
      const row=el('label',undefined,'extra-check'),c=el('input');c.type='checkbox';c.checked=selected.has(opt);checks.push([opt,c]);row.append(c,el('span',opt+(options.includes(opt)?'':' · não consta no catálogo atual')));
      c.addEventListener('change',()=>{const before=menuBefore(key);if(c.checked){selected.add(opt);if([...selected].join('\n').length>1500){selected.delete(opt);c.checked=false;message.textContent='Limite de 1500 caracteres por categoria. Revise a seleção.';return;}}else selected.delete(opt);update();syncMenuChange(key,before);});list.append(row);
     }
     syncs[key]=()=>{selected.clear();for(const val of String(values[key]||'').split('\n').filter(Boolean))selected.add(val);for(const [opt,checkbox] of checks)checkbox.checked=selected.has(opt);update();};outer.append(list);update();grid.append(outer);
    }else{
     const l=el('label',label),input=el(options.length?'select':'input');
     if(options.length){const first=el('option','Selecione');first.value='';input.append(first);for(const opt of [...new Set([...options,...(prior?[prior]:[])])]){const o=el('option',opt+(options.includes(opt)?'':' · não consta no catálogo atual'));o.value=opt;input.append(o);}}
     else{input.type=key.startsWith('horario_')?'time':key.startsWith('data_')?'date':'text';input.maxLength=1500;}
     input.value=prior;syncs[key]=()=>{input.value=values[key]||'';};const updateValue=()=>{const before=menuBefore(key);values[key]=input.value;syncMenuChange(key,before);};input.addEventListener('input',updateValue);input.addEventListener('change',updateValue);l.append(input);grid.append(l);
    }
   }
   group.append(grid);sec.append(group);
  }
  const copy=button('Atualizar cardápio operacional com seleções',()=>{
   const targets=conflicts.size?[...conflicts]:Object.keys(MENU_DOC_MAP).filter(k=>menuSummaryFor(k,values));
   const combined=Object.fromEntries(targets.map(target=>[target,menuSummaryFor(target,values)]));
   if(Object.values(combined).some(v=>v.length>1500)){message.textContent='Algumas seleções excedem o limite do resumo de O.S.; revise antes de copiar.';return;}
   for(const [target,value] of Object.entries(combined))fields[target].value=value;
   conflicts.clear();showConflicts();
   message.textContent='Cardápio operacional atualizado com as seleções. Confira e salve o evento.';
  });
  sec.append(conflictNote,copy,keepDescriptions);
 }).catch(()=>{message.textContent='Não foi possível consultar o catálogo. Os dados salvos foram preservados.';});
 return {read,replaceMenu,hasPending};
}

function renderPaymentSchedule(host,profile,getTotal){
 const section=el('section',undefined,'wide profile-section'),list=el('div'),summary=el('p',undefined,'small');summary.setAttribute('role','status');summary.setAttribute('aria-live','polite');
 section.append(el('h3','Cronograma financeiro'),el('p','Registre cada pagamento combinado. Este cronograma é interno até a integração oficial de parcelas ser confirmada.','small muted'),list,summary);
 const rows=[];
 const read=()=>normalizePaymentSchedule(rows.map(x=>({type:x.type.value,due_date:x.date.value,amount_cents:Math.round(parseFinanceNumber(x.amount.value)*100)})));
 function update(){try{const v=paymentScheduleSummary(read(),getTotal());summary.textContent=v.schedule.length===0?'Nenhum pagamento programado.':v.expected===null?'Programado: '+money(v.scheduled/100)+' · orçamento ainda não validado.':'Programado: '+money(v.scheduled/100)+' · '+(v.ok?'Conciliado com o orçamento':v.difference>0?'Falta programar '+money(v.difference/100):'Excede o orçamento em '+money(-v.difference/100));}catch(e){summary.textContent=e.message;}}
 function add(item={}){
  if(rows.length>=24){summary.textContent='Limite de 24 pagamentos.';return;}
  const row=el('div',undefined,'form-grid'),type=el('select'),date=el('input'),amount=el('input');date.type='date';amount.type='text';amount.inputMode='decimal';amount.placeholder='0,00';
  for(const [key,label] of [['sinal','Sinal'],['parcela','Parcela'],['saldo','Saldo'],['integral','Integral']]){const o=el('option',label);o.value=key;type.append(o);}type.value=item.type||'parcela';date.value=item.due_date||'';amount.value=item.amount_cents?(item.amount_cents/100).toFixed(2).replace('.',','):'';
  const controls={row,type,date,amount};rows.push(controls);
  for(const [label,input] of [['Tipo',type],['Vencimento',date],['Valor (R$)',amount]]){const l=el('label',label);l.append(input);row.append(l);input.addEventListener('input',update);input.addEventListener('change',update);}
  row.append(button('Remover pagamento',()=>{rows.splice(rows.indexOf(controls),1);row.remove();update();}));list.append(row);update();
 }
 section.append(button('Adicionar pagamento',()=>add()),button('Atualizar conciliação',update));host.append(section);
 for(const item of normalizePaymentSchedule(profile.payment_schedule))add(item);
 update();return {read,update};
}
function renderProfileFields(f,form,r,getTotal,menuRevisions){
 const p=profileFor(r.contract_profile),fields={},sec=el('details',undefined,'wide profile-section');sec.append(el('summary','Dados complementares e cardápio operacional'));const g=el('div',undefined,'form-grid'),pay=el('details',undefined,'wide profile-section'),payGrid=el('div',undefined,'form-grid');pay.open=true;pay.append(el('summary','Forma e condição de pagamento'),el('p','Informe meio de pagamento, sinal, saldo, parcelas e vencimentos negociados. Não há forma ou condição presumida.','small muted'),payGrid);
 for(const [k,label] of PROFILE_FIELDS){const l=el('label',k==='payment_terms'?'Detalhes negociados (sinal, saldo, parcelas e vencimentos)':label),v=el(k.startsWith('menu_')||['billing_address','layout','payment_terms'].includes(k)?'textarea':'input');v.name='profile_'+k;v.maxLength=k==='document_identifier'?32:k==='event_end'?5:k==='signer_name'?160:1500;if(k==='event_end')v.type='time';v.value=p[k];fields[k]=v;l.append(v);(['payment_method','payment_terms'].includes(k)?payGrid:g).append(l);}
 const msg=el('p','Selecione o pacote para carregar o cardápio disponível.','small');msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');
 const select=f.querySelector('[name=package]');let pending=false,automatedSignature=null,previous=select.value;
 const paymentNote=el('p','Formas e condições oficiais não carregadas. Preenchimento manual, sujeito a confirmação.','small muted');
 const catalogPromise=canLink&&r.scope==='recreio'?req('/rest/v1/ep_docsales_catalog?select=catalog&id=eq.recreio'):Promise.resolve([]);
 const official=renderDocFieldIntake(f,r,fields,catalogPromise);
 let conditionChoices=[],conditionChoice='',conditionChanged=false;
 function currentProfile(){return {...Object.fromEntries(PROFILE_FIELDS.map(([k])=>[k,fields[k].value])),docsales_fields:official.read()};}
 const keep=button('Manter cardápio como personalizado',()=>{pending=false;automatedSignature=null;previous=select.value;keep.hidden=true;msg.textContent='Cardápio personalizado mantido por escolha do operador. Confira a composição para o novo pacote.';});
 keep.hidden=true;
 function apply(){
  const effective=effectivePackageMenu(menuRevisions,select.value),preset=effective?.menu;
  for(const [k] of MENU_KEYS)fields[k].value=preset?.[k]||'';
  if(preset?.child_age&&!fields.child_age.value)fields.child_age.value=preset.child_age;
  official.replaceMenu(preset?select.value:'',effective?.official??null);
  pending=false;previous=select.value;keep.hidden=true;
  automatedSignature=menuSignature(currentProfile(),official.read());
  msg.textContent=effective?.source==='local_active'?'Cardápio da central · revisão '+effective.revision+' aplicada. Confira as escolhas finais do cliente.':preset?'Cardápio de referência preenchido automaticamente. Confira as inclusões: a composição padrão por pacote ainda não foi confirmada pelo DocSales.':'Sem composição confirmada para este pacote. Os itens do pacote anterior não foram carregados; selecione ou preencha os novos itens.';
  if(menuRevisions===null)msg.textContent='Central indisponível. Nenhuma referência foi preenchida automaticamente; revise manualmente ou atualize os dados antes de salvar.';
  sec.open=true;
 }
 const applyButton=button('Aplicar cardápio do pacote / substituir itens',apply);
 select.addEventListener('change',()=>{
  if(select.value===previous&&!pending)return;
  if(referenceMenuTransition(currentProfile(),official.read(),automatedSignature)==='replace')apply();
  else{pending=true;keep.hidden=false;sec.open=true;msg.textContent='O pacote mudou. Existem itens já cadastrados ou personalizados: aplique a nova referência (limpa os itens anteriores) ou confirme que deseja mantê-los como cardápio personalizado.';}
 });
 sec.append(msg,applyButton,keep,g);f.insertBefore(pay,f.querySelector('.profile-section'));f.insertBefore(sec,pay);pay.append(paymentNote);
 // Do not modify saved event menus merely by reopening. For a new or empty draft use the reference.
 if(!r.id||(!r.contract_profile&&MENU_PRESETS[select.value]&&!latestMenuRevision(menuRevisions,select.value,'active')))apply();
 else msg.textContent='Cardápio salvo preservado. Ao mudar o pacote, revise ou carregue a nova referência.';
 // A delayed catalog response may populate exact reference choices; keep the baseline in sync
 // only when nothing else has been manually changed.
 catalogPromise.then(()=>{if(automatedSignature!==null){const profile=currentProfile();if(JSON.stringify(menuValues(profile))===JSON.stringify(menuValues(effectivePackageMenu(menuRevisions,select.value)?.menu))&&!pending)automatedSignature=menuSignature(profile,official.read());}}).catch(()=>{});
 const schedule=renderPaymentSchedule(pay,p,getTotal);
 catalogPromise.then(res=>{
  const c=res?.[0]?.catalog,methods=officialPaymentOptions(c,'payment_methods');conditionChoices=officialPaymentOptions(c,'payment_conditions');
  if(methods.length){const picker=el('select');const placeholder=el('option','Selecionar meio registrado');placeholder.value='';picker.append(placeholder);for(const name of methods){const o=el('option',name);o.value=name;picker.append(o);}picker.value=methods.includes(fields.payment_method.value)?fields.payment_method.value:'';picker.addEventListener('change',()=>{if(methods.includes(picker.value))fields.payment_method.value=picker.value;});fields.payment_method.parentElement.append(picker);fields.payment_method.addEventListener('input',()=>{picker.value=methods.includes(fields.payment_method.value)?fields.payment_method.value:'';});}
  if(conditionChoices.length){
   const l=el('label','Condição oficial DocSales'),picker=el('select'),placeholder=el('option','Selecione a condição');placeholder.value='';placeholder.disabled=true;picker.append(placeholder);
   for(const name of conditionChoices){const o=el('option',name);o.value=name;picker.append(o);}
   conditionChoice=officialPaymentCondition(c,currentProfile())||'';picker.value=conditionChoice;
   const raw=p.docsales_fields?.faturado_ou_antecipado;
   if(raw&&!conditionChoice)paymentNote.textContent='Condição anterior não confirmada ou divergente. Selecione uma condição oficial para corrigir sem perder os detalhes negociados.';
   else paymentNote.textContent=methods.length+' meios e '+conditionChoices.length+' condições confirmados no DocSales.';
   picker.addEventListener('change',()=>{if(!conditionChoices.includes(picker.value))return;conditionChoice=picker.value;conditionChanged=true;const next=applyPaymentCondition(currentProfile(),conditionChoice,conditionChoices);fields.payment_terms.value=next.payment_terms||'';paymentNote.textContent='Condição selecionada. Confira detalhes de sinal, parcelas e vencimentos antes de salvar.';});
   l.append(picker);payGrid.prepend(l);
  }else if(methods.length)paymentNote.textContent=methods.length+' meios ativos. Condições oficiais indisponíveis; confira na minuta.';
 }).catch(()=>{});
 return {refreshSchedule:schedule.update,read:()=>{if(pending)throw Error('Confirme o cardápio após mudar o pacote antes de salvar.');if(official.hasPending())throw Error('Resolva as divergências entre as seleções DocSales e o cardápio operacional antes de salvar.');let profile=currentProfile();if(conditionChanged||(conditionChoice&&officialPaymentCondition({payment_conditions:conditionChoices},profile)===conditionChoice))profile=applyPaymentCondition(profile,conditionChoice,conditionChoices);const items=schedule.read();if(items.length)profile.payment_schedule=items;return profileFor(profile);}};
}
function renderDocSalesPreparation(host,r,v,error){
 host.replaceChildren();
 const panel=el('section',undefined,'panel');
 panel.append(el('h2','Contrato oficial · DocSales'),el('p','A minuta oficial deve ser gerada pelo modelo do DocSales. Confira o cadastro e a composição antes de emitir.','muted'));
 const facts=el('div',undefined,'os-facts');
 for(const [label,value] of [['Pacote do evento',r.package],['Contratante',r.name],['Convidados',v?String(v.guests):r.guests],['Orçamento',v?money(v.total):r.amount==null?'A definir':money(r.amount)]]){
  const f=el('div');f.append(el('span',label,'small muted'),el('strong',value||'A definir'));facts.append(f);
 }
 panel.append(facts);
 const menu=el('details',undefined,'panel');menu.append(el('summary','Alimentos e bebidas selecionados'));const listed=MENU_KEYS.filter(([key])=>r.contract_profile?.[key]);
 if(listed.length){menu.open=true;for(const [key,label] of listed){menu.append(el('strong',label),el('p',r.contract_profile[key],'small'));}}
 else menu.append(el('p','Cardápio não preenchido ou aguardando conferência.','small muted'));panel.append(menu);
 const payment=paymentScheduleSummary(r.contract_profile?.payment_schedule,v?.total);const paymentPanel=el('section',undefined,'panel');paymentPanel.append(el('h4','Cronograma de pagamentos'),el('p',payment.error||(!payment.schedule.length?'Nenhum pagamento programado.':payment.ok?'Pagamentos conciliados com o orçamento.':payment.difference===null?'Orçamento indisponível para conciliação.':payment.difference>0?'Falta programar '+money(payment.difference/100):'Excede o orçamento em '+money(-payment.difference/100)),'notice'));if(payment.schedule.length){const list=el('div');for(const item of payment.schedule)list.append(el('p',item.type+' · '+dateLabel(item.due_date)+' · '+money(item.amount_cents/100),'small'));paymentPanel.append(list);}panel.append(paymentPanel);
 if(error)panel.append(el('p',error,'small'));
 if(canLink&&r.scope==='recreio'){
  const catalog=el('div',undefined,'panel'),out=el('div');
  out.setAttribute('role','status');out.setAttribute('aria-live','polite');
  const lookup=button('Atualizar visualização do catálogo',loadCatalog);
  async function loadCatalog(){
   lookup.disabled=true;out.replaceChildren(el('p','Carregando catálogo oficial registrado…'));
   try{
    const result=await req('/rest/v1/ep_docsales_catalog?select=captured_at,catalog&id=eq.recreio');
    const snapshot=result?.[0], data=snapshot?.catalog;
    if(!data?.template||!Array.isArray(data.services)||!Array.isArray(data.fields)){out.replaceChildren(el('p','Catálogo oficial ainda indisponível para esta sessão.','notice'));return;}
    out.replaceChildren(el('h4',data.template.name),el('p','Modelo oficial · ID '+data.template.id,'small muted'),el('p',data.counts.templates+' modelos na conta · '+data.services.length+' serviços · '+data.fields.length+' campos personalizados','small'),el('p','Consulta de origem: '+data.source+' · '+new Date(snapshot.captured_at).toLocaleString('pt-BR'),'small muted'));
    const service=officialCatalogMatch(data,r);
    out.append(el('h4','Serviço correspondente ao pacote e à data'),el('p',service?service.name+' · ID '+service.id:'Sem produto correspondente confirmado. O pacote atual permanece preservado.','notice'));
    if(service&&Number.isFinite(service.price))out.append(el('p','Preço de referência do catálogo: '+money(service.price)+' (não altera o orçamento).','small'));
    const checks=[...officialPreparationChecks(data,r,v),{label:'Cronograma financeiro conciliado com o orçamento',ok:payment.ok},...docFieldChecks(data,r.contract_profile?.docsales_fields),{label:'Preço de referência informado no catálogo',ok:catalogPrice(service)!==null},{label:'Forma de pagamento correspondente ao catálogo oficial',ok:officialPaymentOptions(data,'payment_methods').includes(r.contract_profile?.payment_method)},{label:'Condição de pagamento correspondente ao catálogo oficial',ok:!!officialPaymentCondition(data,r.contract_profile)}],complete=checks.filter(q=>q.ok).length;
    const review=el('details',undefined,'card');review.append(el('summary','Conferência do cadastro · '+complete+'/'+checks.length+' itens informados'));
    if(complete<checks.length){review.open=true;for(const check of checks.filter(q=>!q.ok))review.append(el('p','A conferir: '+check.label,'small'));}
    if(complete===checks.length)review.append(el('p','Cadastro preenchido. A geração oficial ainda depende da confirmação da API.','small'));
    review.append(el('p','A conferência é local; não envia dados, não confirma a minuta e não verifica a validade jurídica.','small muted'));
    out.append(review);
    const coverage=catalogCoverage(data);out.append(el('p','Cobertura do catálogo: '+coverage.fields+' campos; '+coverage.unclassified.length+' sem classificação. Dados bancários, diretores e e-mails da loja permanecem no modelo oficial.','small muted'));const mapped=officialMappedFields(r,v,data);
    const fields=el('details');fields.append(el('summary','Conferir dados do evento e campos oficiais ('+data.fields.length+')'));
    for(const field of data.fields){
     const b=el('div',undefined,'card'),value=mapped[field.variable];
     b.append(el('strong',field.label||field.name),el('p',field.variable+' · '+field.field_type,'small muted'));if(DOC_ACCOUNT_FIELDS.includes(field.variable))b.append(el('p','Configuração da conta/modelo — mantida no DocSales; não preencher por evento.','small muted'));
     if(value!==undefined&&value!==null&&String(value).trim()){
      b.append(el('p',String(value),'small'));
      
     }else if(['salao','tipo_cardapio'].includes(field.variable)){const local=field.variable==='salao'?r.room:r.package;b.append(el('p','Cadastro local: '+(local||'A definir')+' · sem correspondência contratual única. O cadastro interno permanece disponível; não será convertido para outra opção.','notice'));}
     if(field.options?.length){const d=el('details');d.append(el('summary','Opções disponíveis ('+field.options.length+')'));for(const opt of field.options)d.append(el('p',String(opt),'small'));b.append(d);}
     fields.append(b);
    }
    out.append(fields,el('p','Mapeamento preliminar de dados, não representa a minuta oficial nem envia informações ao DocSales.','small muted'));
   }catch(e){out.replaceChildren(el('p','Não foi possível consultar o catálogo registrado.','notice'));}finally{lookup.disabled=false;}
  }
  catalog.append(el('h3','Catálogo oficial e correspondência'),out,lookup);panel.append(catalog);void loadCatalog();
 }else panel.append(el('p','Catálogo oficial disponível apenas para a gerência no Recreio.','muted'));
 const actions=el('div',undefined,'os-actions');
 for(const label of ['Visualizar contrato oficial','Gerar / enviar contrato']){const b=button(label,()=>{},'primary');b.disabled=true;actions.append(b);}
 panel.append(actions,el('p','Geração por modelo ainda não confirmada na API DocGen. O endpoint e-sign exige um PDF pronto e pode enviar notificações; ele não será usado como substituto. Documentos já vinculados podem ser consultados abaixo.','small'));host.append(panel);
}
async function detail(r,initialTab=0){const menuRevisions=r.kind==='funil'&&r.scope==='recreio'?await loadPackageMenus().catch(()=>null):[];if(!token)return;const existing=!!r.id,editable=r.kind!=='calendario';$('detail').classList.toggle('event-budget-dialog',r.kind==='funil');$('detail-title').textContent=existing?(r.name||'Registro'):'Novo registro';const c=$('detail-content');c.replaceChildren(el('p',scopeLabel(r.scope)+' · '+r.kind+' · '+(r.legacy_status||'Novo registro')));renderUnitClassification(c,r);const form=el('form');let budget=null;const f=el('div',undefined,'form-grid');for(const [label,key,opts] of [['Nome','name'],['Telefone','phone'],['E-mail','email'],['Data','event_date'],['Horário','event_time'],['Salão','room',ROOMS],['Turno','shift',['','Almoço','Jantar','Ambos']],['Tipo','event_type'],['Pacote','package',(root.EVENTOS_PACOTES||[]).map(x=>x.nome)],['Convidados','guests'],['Valor','amount'],['Etapa','stage',r.kind==='funil'?[...STAGES,...RECOVERY]:undefined],['Observações','notes']]){if(r.kind==='funil'&&['guests','amount'].includes(key))continue;const x=input(label,key,r[key],opts);if(!editable)x.lastChild.disabled=true;if(key==='notes')x.classList.add('wide');f.append(x);}if(!existing){const x=el('input');x.type='hidden';x.name='scope';x.value='recreio';f.prepend(x);}let profile=null;if(r.kind==='funil'){profile=renderProfileFields(f,form,r,()=>{try{return budget?.preview()?.total??null;}catch{return null;}},menuRevisions);}form.append(f);if(r.kind==='funil') {form.classList.add('event-edit-form');budget=renderBudget(form,r,()=>profile?.refreshSchedule());profile?.refreshSchedule();}
 if(r.kind==='funil'){
 const out=el('div');out.setAttribute('role','status');out.setAttribute('aria-live','polite');
 const check=()=>{const data=Object.fromEntries(new FormData(form));availabilityOutput(out,roomAvailability(rows,{...data,id:r.id,scope:existing?r.scope:data.scope}));};
 form.addEventListener('input',check);form.addEventListener('change',check);const details=el('details',undefined,'event-availability-toggle');details.append(el('summary','Conferir disponibilidade do salão'),out);form.append(details);check();
 }if(editable){const sb=el('button','Salvar no banco','primary');sb.type='submit';form.append(sb);form.addEventListener('submit',async e=>{e.preventDefault();sb.disabled=true;try{const data=Object.fromEntries(new FormData(form));data.amount=data.amount===''?null:data.amount;const body=existing?patchFor(data):{...patchFor(data),kind:r.kind,scope:data.scope};if(profile)body.contract_profile=profile.read();if(budget){delete body.guests;delete body.amount;const val=budget.payload();if(val){body.financial=val.financial;body.amount=val.total;body.guests=String(val.guests??val.financial.people);}}const path='/rest/v1/ep_records'+(existing?'?id=eq.'+encodeURIComponent(r.id)+'&revision=eq.'+r.revision:'');const result=await req(path,{method:existing?'PATCH':'POST',body,headers:{Prefer:'return=representation'}});if(!result?.length)throw Error('Sem permissão ou registro alterado. Atualize antes de tentar.');$('detail').close();await refresh();notice('Registro salvo.');}catch(e){const p=el('p',e.message,'notice');form.append(p);}finally{sb.disabled=false;}});}c.append(form);if(r.kind==='funil'){
 const sections=[f,form.querySelector('.budget-panel'),el('section'),el('section')],contract=sections[2],operational=sections[3];const avail=form.querySelector('.event-availability-toggle');
 const bar=el('nav',undefined,'edit-tabs');bar.setAttribute('aria-label','Cadastro do evento');
 const total=el('div',r.amount==null?'Orçamento a definir':'Valor salvo: '+money(r.amount),'event-saved-total');function showEstimate(){const v=form.querySelector('.budget-grand strong');if(v&&v.textContent!=='—')total.textContent='Orçamento em tela: '+v.textContent;}form.addEventListener('input',showEstimate);form.addEventListener('click',()=>queueMicrotask(showEstimate));
 c.insertBefore(bar,form);c.insertBefore(total,form);c.append(contract,operational);
 const live=el('div');contract.append(live);function updateLive(){const d=Object.fromEntries(new FormData(form));let v={...r,...patchFor(d),scope:r.scope||'recreio',contract_profile:{}};let fin=null,error='';try{v.contract_profile=profile.read();fin=budget.preview();}catch(e){error=e.message;}renderDocSalesPreparation(live,v,fin,error);}
 const buttons=['Dados do evento','Orçamento','Contrato','Planejamento operacional'].map((label,i)=>button(label,()=>switchTab(i)));
 buttons.forEach(x=>bar.append(x));
 function switchTab(i){sections.forEach((v,j)=>{if(v)v.hidden=j!==i;});form.hidden=i>1;if(avail)avail.hidden=i!==0;if(i===2)updateLive();buttons.forEach((x,j)=>{x.classList.toggle('active',i===j);x.setAttribute('aria-pressed',String(i===j));});}
 if(existing){renderDocuments(contract,r);renderServiceOrder(operational,r);}else{contract.append(el('p','Salve os dados do evento antes de vincular o contrato oficial.','notice'));operational.append(el('p','Salve os dados do evento antes de criar a O.S.','notice'));}
 switchTab(initialTab);
 }
 if(existing){const id=r.id,history=el('div'),archived=el('details',undefined,'panel');archived.append(el('summary','Histórico de alterações'),history);c.append(archived);req('/rest/v1/ep_history?record_id=eq.'+encodeURIComponent(id)+'&order=at.desc&limit=50').then(a=>{if(c.contains(history))history.replaceChildren(...a.map(h=>el('p',h.at+' · '+(h.action==='unit_classified'?'Unidade: '+scopeLabel(h.from_scope)+' → '+scopeLabel(h.to_scope):(h.from_stage||'')+' → '+(h.to_stage||'')))));}).catch(()=>{if(c.contains(history))history.textContent='Histórico indisponível.';});}$('detail').showModal();}
const OS_SECTIONS=[['Cozinha e cardápio',[['menu','Cardápio'],['food_restrictions','Restrições alimentares e alergias'],['kitchen_notes','Observações da cozinha']]],['Bar e bebidas',[['bar_notes','Observações do bar']]],['Montagem do salão',[['layout','Formato da montagem'],['tables','Quantidade de mesas'],['seats','Lugares / distribuição'],['ready_by','Montagem pronta até'],['decor_materials','Decoração e materiais'],['equipment','Equipamentos']]],['Cronograma e equipe',[['schedule','Cronograma operacional'],['team','Dimensionamento da equipe'],['responsibles','Responsáveis por setor'],['guest_adjustments','Ajustes operacionais de convidados'],['general_notes','Observações gerais']]]];
const latestOS=id=>serviceOrders.filter(o=>o.record_id===id).sort((a,b)=>b.revision-a.revision)[0];
function downloadOS(order){savePdf(root.EP_SUMMARY.generateOS(order),'OS-'+String(order.record_id).slice(0,8)+'-rev-'+order.revision+'.pdf');}
function renderServiceOrder(c,r){
 c.replaceChildren(el('h2','Ordem de Serviço'),el('p','Documento interno, sem valores financeiros. Utiliza o evento salvo; ajustes operacionais não alteram o contrato.','small'));
 if(r.scope!=='recreio'){c.append(el('p','Planejamento disponível apenas para a operação Recreio.','notice'));return;}
 const last=latestOS(r.id),stale=last&&String(last.record_revision)!==String(r.revision);
 if(last)c.append(el('p','Revisão '+last.revision+' · '+new Date(last.created_at).toLocaleString('pt-BR'), 'muted'));
 if(stale)c.append(el('p','O evento foi atualizado. Revise e salve uma nova O.S. antes de distribuir.','notice'));
 const isConfirmed=['Fechado','Realizado'].includes(r.stage);
 c.append(el('p',isConfirmed?'Evento confirmado':'Planejamento preliminar — evento ainda não confirmado','badge'));
 const summary=el('div',undefined,'os-facts');for(const [label,val] of [['Contratante',r.name],['Responsável',r.contract_profile?.signer_name],['Telefone',r.phone],['Evento',r.event_type],['Data',dateLabel(r.event_date)],['Horário',[r.event_time,r.contract_profile?.event_end].filter(Boolean).join(' às ')],['Salão',r.room],['Pacote',r.package],['Convidados',r.guests]]){const a=el('div');a.append(el('span',label,'small muted'),el('strong',val||'Não informado'));summary.append(a);}c.append(summary);const menuTable=el('div',undefined,'document-menu');for(const [k,label] of MENU_KEYS){const val=r.contract_profile?.[k];if(val){const x=el('div');x.append(el('strong',label.toUpperCase()),el('p',val));menuTable.append(x);}}if(menuTable.children.length)c.append(el('h3','Alimentos e bebidas do pacote'),menuTable);
 const finance=r.financial?.version===2?r.financial:null;
 if(finance){c.append(el('p','Adultos '+finance.adults.qty+' · Crianças '+finance.children.qty+' · Excedentes '+(finance.extra_adults.qty+finance.extra_children.qty),'muted'));if(finance.extras.length)c.append(el('h3','Extras contratados'),table(finance.extras,[['Produto',x=>x.description],['Quantidade',x=>x.qty],['Cobrança',x=>x.unit]]));}else c.append(el('p','O orçamento histórico não discrimina convidados e extras. Registre os ajustes operacionais manualmente.','notice'));
 if(last){const actions=el('div',undefined,'os-actions'),pv=el('details',undefined,'panel');pv.append(el('summary','Visualizar O.S. salva'));for(const line of root.EP_SUMMARY.serviceOrderLines(last))pv.append(el(line.title?'h4':'p',line.title||line.text));const dl=button('Baixar O.S. PDF',()=>{try{downloadOS(last);}catch(e){notice(e.message);}},'primary');dl.disabled=!!stale;actions.append(dl);c.append(actions,pv);}
 const form=el('form',undefined,'os-form'),initial=last?.planning||{};
 for(const [title,fields] of OS_SECTIONS){const sec=el('details',undefined,'os-section');sec.open=title==='Cozinha e cardápio';sec.append(el('summary',title));const fs=el('div',undefined,'os-fields');for(const [k,label] of fields){const l=el('label',label),t=el('textarea');t.name=k;t.maxLength=1500;t.rows=2;t.value=initial[k]??(k==='menu'?MENU_KEYS.filter(([key])=>r.contract_profile?.[key]).map(([key,label])=>label+': '+r.contract_profile[key]).join('\n')||((root.EVENTOS_PACOTES||[]).find(x=>x.nome===r.package)?.resumo||''):k==='layout'?r.contract_profile?.layout||'':'');l.append(t);fs.append(l);}sec.append(fs);form.append(sec);}
 const save=el('button',last?'Salvar nova revisão da O.S.':'Criar O.S.','primary');save.type='submit';const msg=el('p','','notice');msg.hidden=true;form.append(save,msg);c.append(form);
 form.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{const data=Object.fromEntries(new FormData(form));const result=await req('/rest/v1/ep_service_orders',{method:'POST',body:{record_id:r.id,record_revision:r.revision,revision:(last?.revision||0)+1,planning:data},headers:{Prefer:'return=representation'}});if(!result?.length)throw Error('O.S. não salva. Atualize o evento.');await refresh();const current=rows.find(x=>x.id===r.id);if(!current)throw Error('Evento não está acessível.');renderServiceOrder(c,current);notice('Ordem de serviço salva.');}catch(e){msg.hidden=false;msg.textContent=e.message;}finally{save.disabled=false;}});
}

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
 const section=el('section',undefined,'panel');
 section.append(el('h3','Contratos no DocSales'),el('p','Os contratos permanecem no DocSales. O download consulta a versão assinada diretamente na plataforma.','small'));c.append(section);
 renderContractLinkRequests(section,r);
 const docs=contracts.filter(d=>d.record_id===r.id);
 if(!docs.length){section.append(el('p','Nenhum contrato vinculado ao DocSales. Envio externo desativado nesta homologação.','muted'));return;}
 const labels={draft:'Minuta',pending:'Aguardando assinatura',signed:'Assinado',cancelled:'Cancelado',error:'Indisponível'};
 for(const doc of docs){
  const card=el('div',undefined,'card'),status=el('p','Último estado registrado: '+(labels[doc.state]||'Não informado'),'muted');
  const refreshStatus=button('Consultar assinatura',async()=>{refreshStatus.disabled=true;try{const x=await docSalesRequest(doc,'status');status.textContent='DocSales: '+(labels[x.state]||'Não informado')+(x.available?' · PDF disponível':' · PDF final indisponível');}catch(e){status.textContent=e.message;}finally{refreshStatus.disabled=false;}});
  const download=button('Baixar contrato assinado',async()=>{download.disabled=true;try{savePdf(await docSalesRequest(doc,'download'),'contrato-assinado.pdf');status.textContent=isDemoConfig(config)?'PDF fictício para teste · sem validade.':'PDF recebido diretamente do DocSales.';}catch(e){status.textContent=e.message;}finally{download.disabled=false;}});
  card.append(status,refreshStatus,download);if(!doc.provider_id){refreshStatus.disabled=true;download.disabled=true;card.append(el('p','Aguardando vínculo confirmado.','small'));}
  section.append(card);
 }
}
function exportCsv(list){const keys=['kind','name','event_date','scope','room','stage','amount','phone'];const text=[keys.join(';'),...list.map(r=>keys.map(k=>csvCell(r[k])).join(';'))].join('\n');const url=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='eventos-homologacao.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
for(const opt of $('scope').options){opt.textContent=({'':'Todos os históricos','recreio':'Recreio · operação atual','barra':'Barra · histórico','pendente':'Histórico a classificar'}[opt.value]||opt.textContent);}
for(const t of TABS)$('nav').append(button(t,()=>{tab=t;render();}));
if(isDemoConfig(config)){
 const enter=$('demo-enter');
 if(enter)enter.addEventListener('click',async()=>{enter.disabled=true;try{await acceptToken('mock-only',3600);loginMsg('');}catch{clear();loginMsg('Não foi possível abrir a demonstração. Recarregue a página.');}finally{enter.disabled=false;}});
}else{
$('login-form').addEventListener('submit',async e=>{e.preventDefault();try{const redirect=location.origin+location.pathname;if(!isAuthOrigin(location))throw Error('A autenticação requer origem HTTPS autorizada.');await req('/auth/v1/otp?redirect_to='+encodeURIComponent(redirect),{auth:false,method:'POST',body:otpRequestBody($('email').value)});loginMsg('Se autorizado, verifique seu e-mail. Abra o link de acesso ou informe o código recebido.');$('otp-form').hidden=false;}catch{loginMsg('Não foi possível confirmar o envio. Verifique seu e-mail e tente novamente mais tarde. O acesso é restrito a contas cadastradas.');}});
$('otp-form').addEventListener('submit',async e=>{e.preventDefault();try{const x=await req('/auth/v1/verify',{auth:false,method:'POST',body:{email:$('email').value.trim(),token:$('otp').value.trim(),type:'email'}});await acceptToken(x.access_token,x.expires_in);}catch(e){clear();loginMsg(e.message);}});
}
$('logout').addEventListener('click',async()=>{try{await req('/auth/v1/logout',{method:'POST'});}catch{}finally{clear();loginMsg('Sessão encerrada.');}});
$('reload').addEventListener('click',()=>refresh().catch(e=>notice(e.message)));for(const id of ['scope','start','end','search'])$(id).addEventListener('input',render);
$('clear-filters').addEventListener('click',()=>{for(const id of ['start','end','search'])$(id).value='';$('scope').value='recreio';render();});
$('new').addEventListener('click',()=>detail(safeDraft(tab==='Funil'?'funil':tab==='Clientes'?'cliente':'agenda','recreio')));
$('close').addEventListener('click',()=>$('detail').close());
const hash=new URLSearchParams(location.hash.slice(1));if(hash.has('access_token')){history.replaceState(null,'',location.pathname+location.search);if(!isDemoConfig(config))acceptToken(hash.get('access_token'),hash.get('expires_in')).catch(e=>{clear();loginMsg(e.message);});}
})(typeof window==='undefined'?globalThis:window);


