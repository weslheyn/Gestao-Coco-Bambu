// Local PDF generation: no contract clauses, signature or network request.
(function(root){
'use strict';
const enc=s=>Array.from(String(s),c=>{
 const n=c.charCodeAt(0); return n>=32&&n<=126||n>=160&&n<=255?String.fromCharCode(n):c==='–'?String.fromCharCode(150):c==='—'?String.fromCharCode(151):'?';
}).join('');
const literal=s=>enc(s).replace(/[\\()]/g,'\\$&');
function wrap(value,limit=49){
 const words=String(value??'Não informado').replace(/[\u0000-\u001f\u007f]/g,' ').trim().split(/\s+/);
 const lines=[];let line='';
 for(let word of words){while(word.length>limit){if(line){lines.push(line);line='';}lines.push(word.slice(0,limit));word=word.slice(limit);}
 if(!word)continue;if(line&&line.length+word.length+1>limit){lines.push(line);line='';}line+=(line?' ':'')+word;}
 if(line)lines.push(line);return lines.length?lines:['Não informado'];
}
function generate(r){
 if(!r||r.kind!=='funil')throw Error('Selecione um evento comercial.');
 const fields=[['Cliente',r.name],['Unidade',({barra:'Barra',recreio:'Recreio',pendente:'A classificar'})[r.scope]||r.scope],['Salão',r.room],['Data',r.event_date],['Horário',r.event_time],['Turno',r.shift],['Tipo',r.event_type],['Pacote',r.package],['Convidados',r.guests],['Valor',r.amount==null?'Não informado':Number(r.amount).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})],['Etapa',r.stage],['Revisão',r.revision]];
 const lines=fields.flatMap(([k,v])=>wrap(k+': '+(v||'Não informado')));
 const pages=[];for(let i=0;i<lines.length;i+=32)pages.push(lines.slice(i,i+32));
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
 const pageIds=[];
 const text=(x,y,size,s)=>'BT /F1 '+size+' Tf '+x+' '+y+' Td ('+literal(s)+') Tj ET\n';
 pages.forEach((page,index)=>{
  const id=objs.length+1,streamId=id+1;pageIds.push(id);
  let stream='0.176 0.106 0.071 rg\n'+text(50,782,20,'COCO BAMBU | EVENTOS PREMIUM')+text(50,753,14,'Resumo comercial - conferência interna')+'0.72 0.47 0.21 RG 50 735 m 545 735 l S\n0 0 0 rg\n';
  page.forEach((line,i)=>stream+=text(50,710-i*18,10,line));
  stream+=text(50,65,10,'SEM VALIDADE CONTRATUAL - NÃO ASSINADO')+text(50,48,9,'Página '+(index+1)+' / '+pages.length);
  objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents '+streamId+' 0 R >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
 });
 objs[1]='<< /Type /Pages /Kids ['+pageIds.map(i=>i+' 0 R').join(' ')+'] /Count '+pageIds.length+' >>';
 let pdf='%PDF-1.4\n';const offsets=[0];objs.forEach((o,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
 const start=pdf.length;pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
 return Uint8Array.from(pdf,c=>c.charCodeAt(0));
}
if(typeof module!=='undefined'&&module.exports)module.exports={generate};
else root.EP_SUMMARY={generate};
})(typeof window==='undefined'?globalThis:window);
