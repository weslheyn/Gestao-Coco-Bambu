const assert=require('node:assert/strict');
const {PDFDocument}=require('pdf-lib');
const {generate}=require('./event_summary');
(async()=>{
 const bytes=generate({kind:'funil',scope:'barra',name:'Cliente fictício (teste) \\',room:'Salão Barra',event_date:'2027-06-01',event_time:'19:00',shift:'Jantar',package:'Fictício',guests:'80',amount:5000,stage:'Fechado',revision:1});
 const pdf=await PDFDocument.load(bytes);
 assert.equal(pdf.getPageCount(),1);
 assert.match(Buffer.from(bytes).toString('latin1'),/SEM VALIDADE CONTRATUAL/);
 assert.throws(()=>generate({kind:'cliente'}));
 const long=await PDFDocument.load(generate({kind:'funil',name:'Nome longo '.repeat(500),revision:1}));
 assert(long.getPageCount()>1);
 console.log('PASS: PDF aberto por parser independente, paginação, texto escapado, marca de não validade contratual e rejeição de registros não comerciais.');
})().catch(e=>{console.error(e);process.exitCode=1});
