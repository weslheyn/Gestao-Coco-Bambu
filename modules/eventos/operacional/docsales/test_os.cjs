const assert=require('node:assert/strict');
const {generateOS,serviceOrderLines}=require('./event_summary.js');
const order={record_id:'ficticio-001',revision:2,created_at:'2026-12-28T15:00:00Z',snapshot:{signer_name:'Responsável fictício',event_end:'18:00',menu:{menu_starters:'Entrada fictícia',menu_mains:'Prato fictício',menu_drinks:'Água com gás'},name:'Cliente Fictício',phone:'(21) XXXX-XXXX',event_type:'Aniversário',event_date:'2027-01-08',event_time:'14:00',room:'Salão Jeri',shift:'Almoço',package:'Pérola',guests:'20',stage:'Fechado',groups:{adults:19,children:1,extra_adults:0,extra_children:0},extras:[{description:'Chopp',qty:20,unit:'pessoa',price:999.99}],amount:999.99},planning:{menu:'Cardápio fictício',layout:'Mesas redondas',schedule:'12:30 montagem\n14:00 recepção',general_notes:'Teste de revisão'}};
const pdf=generateOS(order),text=Buffer.from(pdf).toString('latin1');
assert(text.startsWith('%PDF-1.4'));assert(text.includes('ORDEM DE SERVI'));assert(text.includes('CONFIRMADO'));assert(text.includes('Chopp'));assert(text.includes('Prato fict'));assert(text.includes('18:00'));assert(text.includes('EXTRAS CONTRATADOS'));assert(!text.includes('999.99'));assert(text.includes('14:00'));assert(!text.includes('MAPA DE MESAS'));assert(text.includes('/MediaBox [0 0 595 842]'));
assert(serviceOrderLines(order).some(x=>x.text?.includes('19')));
require('fs').writeFileSync('/tmp/eventos-os-test.pdf',pdf);
console.log('PASS: O.S. A4, contratação e extras sem preços, revisão, status e cronograma.');
