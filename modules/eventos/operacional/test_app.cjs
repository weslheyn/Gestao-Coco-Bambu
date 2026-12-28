const assert=require('node:assert/strict');
const {STAGES,RECOVERY,TABS,filterRows,calc,csvCell,patchFor,safeDraft,otpRequestBody,isAuthOrigin,dateLabel}=require('./app.js');
assert.equal(STAGES.length,11);assert.equal(TABS.length,9);assert.equal(new Set(STAGES).size,11);
const fake=[{id:'a',kind:'funil',scope:'barra',stage:'Fechado',amount:'100.00',name:'Fictício',event_date:'2027-01-01'},{id:'b',kind:'calendario',scope:'barra',stage:'Fechado',amount:100,name:'Fictício',event_date:'2027-01-01'},{id:'c',kind:'cliente',scope:'pendente',name:'Outro',event_date:''}];
assert.deepEqual(calc(fake),{opportunities:1,closed:1,confirmedValue:100,forecast:0,calendar:1,clients:1});
assert.equal(filterRows(fake,{scope:'barra',search:'fictício',start:'2027-01-01',end:'2027-01-01'}).length,2);
assert.equal(filterRows(fake,{start:'2027-01-01'}).length,2);
assert.equal(csvCell('=1+1'),'"\'=1+1"');
assert.equal(csvCell('hello "x"'),'"hello ""x"""');
assert.equal(safeDraft('funil','barra').stage,'Lead');
assert(!('scope' in patchFor({...fake[0],scope:'recreio'})));
assert(!('id' in patchFor(fake[0])));
assert(RECOVERY.includes('Cancelado'));
assert.deepEqual(otpRequestBody(' gerente@example.invalid '),{email:'gerente@example.invalid',create_user:false});
assert(isAuthOrigin({protocol:'http:',hostname:'127.0.0.1'}));assert(isAuthOrigin({protocol:'https:',hostname:'demo.invalid'}));assert(!isAuthOrigin({protocol:'http:',hostname:'demo.invalid'}));assert.equal(dateLabel('2027-01-02'),'02/01/2027');
console.log('PASS: 11 etapas, nove áreas, filtros, cálculo sem duplicidade, CSV seguro, patch sem alteração de unidade/ID.');

const {roomAvailability,validDate}=require('./app.js');
const q={scope:'barra',event_date:'2027-01-02',room:'Salão Barra',shift:'Almoço'};
const mk=(over={})=>({id:'a',kind:'funil',scope:'barra',event_date:q.event_date,room:q.room,shift:q.shift,stage:'Fechado',...over});
const state=(r,query=q)=>roomAvailability(r,query).state;
assert.equal(state([]),'clear');assert.equal(state([mk()]),'conflict');assert.equal(state([mk({scope:'recreio'})]),'clear');assert.equal(state([mk({shift:'Jantar'})]),'clear');assert.equal(state([mk({shift:'Ambos'})]),'conflict');assert.equal(state([mk({room:'Salão Barra + Beira Mar + Varanda'})]),'conflict');assert.equal(state([mk({room:'Salão Vasto'})]),'clear');assert.equal(state([mk({stage:'Lead'})]),'negotiation');assert.equal(state([mk({stage:'Cancelado'})]),'clear');assert.equal(state([mk({scope:'pendente'})]),'review');assert.equal(state([mk({room:'A definir'})]),'review');assert.equal(state([mk({shift:''})]),'review');assert.equal(state([mk({kind:'calendario',room:'',shift:''})]),'review');assert.equal(state([mk({kind:'cliente'})]),'clear');assert.equal(state([mk()],{...q,id:'a'}),'clear');assert.equal(state([],{...q,scope:'pendente'}),'incomplete');assert.equal(state([],{...q,event_date:'2027-02-30'}),'incomplete');assert(!validDate('2027-13-01'));assert.equal(state([mk({scope:'pendente'}),mk({id:'b'})]),'conflict');
console.log('PASS: verificações de disponibilidade indicativa, sobreposição, dados incompletos e isolamento de unidades.');

const {canRequestLink,contractLinkPayload}=require('./app.js');
const linkEvent={id:'synthetic',kind:'funil',stage:'Fechado',revision:3};
assert(canRequestLink(linkEvent));assert(!canRequestLink({...linkEvent,stage:'Lead'}));assert(!canRequestLink({...linkEvent,kind:'cliente'}));assert(!canRequestLink({...linkEvent,revision:0}));assert.deepEqual(contractLinkPayload(linkEvent,' fake-doc-123 '),{record_id:'synthetic',record_revision:3,provider_id:'fake-doc-123'});assert.throws(()=>contractLinkPayload(linkEvent,'https://example.invalid/secret'));assert.throws(()=>contractLinkPayload(linkEvent,'x'.repeat(121)));assert.throws(()=>contractLinkPayload({...linkEvent,stage:'Lead'},'fake-doc'));
console.log('PASS: solicitação de conferência com ID canônico, etapa e revisão válidas; sem envio ou URL.');

const {modelIntent,mayPrepare,preparationPayload,draftChecklist}=require('./app.js');
const item={id:'demo',scope:'barra',kind:'funil',stage:'Reunião de alinhamento',name:'Fictício',email:'fake@example.invalid',event_date:'2027-02-01',room:'Salão Barra',shift:'Almoço',package:'Gold',guests:'20',amount:1200};
assert.equal(modelIntent('barra'),'barra_standard');assert.equal(modelIntent('pendente'),null);assert(mayPrepare(item));assert(!mayPrepare({...item,scope:'pendente'}));assert(!mayPrepare({...item,stage:'Lead'}));assert.equal(preparationPayload(item,{payment_terms:'  Teste  '}).payment_terms,'Teste');assert.throws(()=>preparationPayload(item,{payment_terms:'a'.repeat(1001)}));assert.equal(draftChecklist(item,{}).filter(x=>x[1]).length,8);assert.equal(draftChecklist(item,{document_identifier:'fictício',billing_address:'fictício',signer_name:'fictício',payment_terms:'fictício'}).filter(x=>x[1]).length,12);
console.log('PASS: modelo candidato por unidade, etapa pré-contrato, validação dos limites e checklist preliminar.');

const {financialValues,initialCalendarMonth,calendarEvents}=require('./app.js');
const f={people:15,price:'239,90',rate:13,extra_people:0,extra_price:0,extra_rate:13,consumption_rate:13,extras:[0,0]};
assert.equal(financialValues(f).total,4066.31);assert.equal(financialValues({...f,extra_people:2,extra_price:100,extras:[100,50]}).total,4461.81);assert.throws(()=>financialValues({...f,rate:-1}));assert.throws(()=>financialValues({...f,people:1.5}));assert.equal(initialCalendarMonth([{kind:'funil',event_date:'2027-01-02'}],'2026-12-28'),'2027-01');assert.equal(calendarEvents([{kind:'cliente',event_date:'2027-01-02'},{kind:'funil',event_date:'2027-01-02'}]).length,1);console.log('PASS: cálculo A+B+C, taxas e calendário com mês que contém eventos.');

const {detailedFinancial}=require('./app.js');
const group=(qty,price,rate=13)=>({qty,price,rate});
const detailed={version:2,adults:group(19,164.90),children:group(1,82.45),extra_adults:group(2,100),extra_children:group(0,0),extras:[{description:'Chopp',unit:'pessoa',qty:10,price:35,service:true},{description:'Vinho',unit:'unidade',qty:2,price:120,service:false}]};
const d=detailedFinancial(detailed);
assert.equal(d.A.total,3633.57);assert.equal(d.B.total,226);assert.equal(d.C.total,635.50);assert.equal(d.total,4495.07);assert.equal(d.guests,22);assert.equal(d.extraLines[0].fee,45.5);
assert.throws(()=>detailedFinancial({...detailed,extras:Array(6).fill(detailed.extras[0])}));assert.throws(()=>detailedFinancial({...detailed,extras:[{...detailed.extras[0],description:''}]}));
const q2={scope:'recreio',event_date:'2027-01-02',room:'Leblon + Jeri',shift:'Almoço'};
assert.equal(state([mk({...q2,room:'Salão Jeri'})],q2),'conflict');assert.equal(state([mk({...q2,room:'Salão Leblon'})],{...q2,room:'Salão Jeri'}),'clear');assert.equal(state([mk({...q2,room:'Loja inteira'})],{...q2,room:'Salão Jeri'}),'conflict');
console.log('PASS: adultos/crianças, excedentes, extras por unidade/pessoa, taxa individual, limite 5, conflitos Leblon/Jeri.');
const {contractRows,profileFor,MENU_PRESETS}=require('./app.js');
const cp=profileFor({signer_name:'Teste',child_age:'6 a 10 anos'});assert.equal(Object.keys(cp).length,16);assert.equal(cp.signer_name,'Teste');assert(MENU_PRESETS['Pérola'].menu_mains.includes('Camarão'));assert(MENU_PRESETS['Mini Coffee + Buffet'].menu_coffee.includes('Pães'));
const cv=detailedFinancial({version:2,adults:{qty:10,price:100,rate:13},children:{qty:2,price:50,rate:13},extra_adults:{qty:0,price:0,rate:13},extra_children:{qty:0,price:0,rate:13},extras:[{description:'Chopp',qty:3,price:10,unit:'pessoa',service:false}]});
const cr=contractRows({package:'Pérola',contract_profile:cp},cv);assert.equal(cr.length,3);assert.equal(cr.reduce((a,b)=>a+b.total,0),cv.total);assert(cr[1].label.includes('6 a 10 anos'));assert.equal(cr[2].rate,0);console.log('PASS: linhas de contrato, taxa, menu e soma idêntica ao orçamento.');
