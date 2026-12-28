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
function serviceOrderLines(order){
 if(!order||!order.snapshot||!order.planning)throw Error('Salve a ordem de serviço antes de gerar o PDF.');
 const r=order.snapshot,p=order.planning,g=r.groups||{},lines=[];
 const section=(title,fields)=>{lines.push({title});for(const [label,value] of fields){const text=String(value??'').trim()||'Não informado';for(const paragraph of text.split(/\r?\n/)){const wrapped=wrap(label+': '+paragraph,76);wrapped.forEach(x=>lines.push({text:x}));}}};
 section('EVENTO E CONTRATANTE',[['Evento',r.event_type],['Contratante',r.name],['Responsável',r.signer_name],['Telefone',r.phone],['Data',r.event_date],['Horário / turno',[r.event_time,r.event_end,r.shift].filter(Boolean).join(' / ')],['Salão',r.room],['Pacote',r.package],['Convidados',r.guests],['Adultos',g.adults],['Crianças',g.children],['Adultos excedentes',g.extra_adults],['Crianças excedentes',g.extra_children],['Ajustes operacionais (não alteram contrato)',p.guest_adjustments]]);
 section('COZINHA',[['Entrada',r.menu?.menu_starters],['Prato principal',r.menu?.menu_mains],['Sobremesa',r.menu?.menu_desserts],['Mini coffee break',r.menu?.menu_coffee],['Bebidas contratadas',r.menu?.menu_drinks],['Outros itens',r.menu?.menu_other],['Cardápio / ajustes',p.menu],['Restrições alimentares',p.food_restrictions],['Orientações',p.kitchen_notes]]);
 section('BAR E EXTRAS',[['Extras contratados',(r.extras||[]).map(x=>x.description+' — '+x.qty+' '+x.unit).join('; ')||'Nenhum extra discriminado'],['Orientações',p.bar_notes]]);
 section('SALÃO E MONTAGEM',[['Formato',p.layout],['Mesas',p.tables],['Lugares',p.seats],['Montagem pronta até',p.ready_by],['Decoração e materiais',p.decor_materials],['Equipamentos',p.equipment]]);
 section('CRONOGRAMA E EQUIPE',[['Cronograma',p.schedule],['Equipe',p.team],['Responsáveis',p.responsibles],['Observações gerais',p.general_notes]]);
 return lines;
}
function generateOS(order){
 const r=order.snapshot,m=r.menu||{},lines=serviceOrderLines(order).filter(x=>!(x.title==='EVENTO E CONTRATANTE'||/^(Evento|Contratante|Responsável|Telefone|Data|Horário \/ turno|Salão|Pacote|Convidados):/.test(x.text||''))),pages=[];let page=[];
 const headerRows=[['EVENTO',r.event_type,'DATA',r.event_date],['CONTRATANTE',r.name,'HORÁRIO',[r.event_time,r.event_end].filter(Boolean).join(' às ')],['RESPONSÁVEL',r.signer_name,'CONVIDADOS',r.guests],['TELEFONE',r.phone,'UNIDADE','Recreio Shopping'],['SALÃO',r.room,'PACOTE',r.package]];
 const a=[['ENTRADA',m.menu_starters],['PRATO PRINCIPAL',m.menu_mains],['SOBREMESA',m.menu_desserts]],b=[['MINI COFFEE BREAK',m.menu_coffee],['BEBIDAS CONTRATADAS',m.menu_drinks],['OUTROS ITENS',m.menu_other]];
 const menuLines=arr=>arr.flatMap(([k,v])=>v?[{title:k},...String(v).split(/\r?\n/).flatMap(x=>wrap(x,35).map(text=>({text})))]:[]);
 const ml=menuLines(a),mr=menuLines(b),hrows=headerRows.map(row=>[wrap(row[1],27),wrap(row[3],23)]),headerH=hrows.reduce((sum,row)=>sum+Math.max(row[0].length,row[1].length)*12+10,0);
 const menuH=Math.min(190,Math.max(ml.length,mr.length,1)*13+20),extraText=wrap((r.extras||[]).map(x=>x.description+' — '+x.qty+' '+x.unit).join('; ')||'Nenhum extra discriminado',76).slice(0,3),extraH=26+extraText.length*13,firstLimit=Math.max(1,Math.floor((610-headerH-menuH-extraH-34)/16));
 for(let i=0;i<lines.length;i++){const l=lines[i];if(page.length>=(pages.length?36:firstLimit)||(l.title&&page.length>=(pages.length?35:firstLimit-1)&&page.length)){pages.push(page);page=[];}page.push(l);}if(page.length)pages.push(page);
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
 const ids=[],t=(x,y,size,s,b=false)=>'BT /F'+(b?'2':'1')+' '+size+' Tf '+x+' '+y+' Td ('+literal(s)+') Tj ET\n';
 const approved=['Fechado','Realizado'].includes(order.snapshot.stage);
 const date=new Date(order.created_at);const formatted=Number.isFinite(date.getTime())?date.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Não informado';
 pages.forEach((page,index)=>{const id=objs.length+1;ids.push(id);let stream='0.176 0.106 0.071 rg\n'+t(44,790,19,'COCO BAMBU | RECREIO',true)+t(44,764,16,'ORDEM DE SERVIÇO - EVENTOS',true)+t(44,743,10,'OS '+String(order.record_id).slice(0,8).toUpperCase()+' | Revisão '+order.revision+' | '+(approved?'CONFIRMADO':'PRELIMINAR'))+t(44,726,9,'Atualização: '+formatted)+'0.72 0.47 0.21 RG 44 714 m 551 714 l S\n';
 let startY=690;
 if(index===0){
  let y=700;headerRows.forEach((row,i)=>{const h=Math.max(hrows[i][0].length,hrows[i][1].length)*12+10;stream+='0.92 0.92 0.92 rg 44 '+(y-h)+' 92 '+h+' re f 335 '+(y-h)+' 82 '+h+' re f 0 0 0 RG 0.5 w 44 '+(y-h)+' 507 '+h+' re S 136 '+(y-h)+' m 136 '+y+' l S 335 '+(y-h)+' m 335 '+y+' l S 417 '+(y-h)+' m 417 '+y+' l S 0 0 0 rg\n'+t(49,y-13,8,row[0],true)+t(340,y-13,8,row[2],true);hrows[i][0].forEach((v,j)=>stream+=t(142,y-13-j*12,9,v));hrows[i][1].forEach((v,j)=>stream+=t(422,y-13-j*12,9,v));y-=h;});
  y-=7;stream+='0.92 0.92 0.92 rg 44 '+(y-20)+' 507 20 re f 0 0 0 RG 44 '+(y-20)+' 507 20 re S 0 0 0 rg\n'+t(50,y-13,10,'CARDÁPIO E BEBIDAS DO PACOTE',true);y-=20;
  stream+='44 '+(y-menuH)+' 507 '+menuH+' re S 297 '+(y-menuH)+' m 297 '+y+' l S\n';
  [ml,mr].forEach((arr,j)=>{const xx=j?305:51;arr.slice(0,Math.floor((menuH-10)/13)).forEach((v,i)=>stream+=t(xx,y-13-i*13,9,v.title||v.text,!!v.title));if(!arr.length)stream+=t(xx,y-13,9,'Não informado');});y-=menuH+6;stream+='0.92 0.92 0.92 rg 44 '+(y-20)+' 507 20 re f 0 0 0 RG 44 '+(y-extraH)+' 507 '+extraH+' re S 0 0 0 rg\n'+t(50,y-13,10,'EXTRAS CONTRATADOS',true);extraText.forEach((v,i)=>stream+=t(50,y-30-i*13,9,v));startY=y-extraH-16;
 }
 page.forEach((line,i)=>{const y=startY-i*16;if(line.title)stream+='0.96 0.93 0.88 rg 44 '+(y-4)+' 507 16 re f\n0.176 0.106 0.071 rg\n'+t(50,y,10,line.title,true);else stream+='0.15 0.10 0.07 rg\n'+t(50,y,10,line.text);});
 stream+=t(44,78,9,'USO INTERNO - COZINHA, SALÃO, BAR E GERÊNCIA',true)+t(44,61,9,'Página '+(index+1)+' / '+pages.length);
 objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(id+1)+' 0 R >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');});
 objs[1]='<< /Type /Pages /Kids ['+ids.map(i=>i+' 0 R').join(' ')+'] /Count '+ids.length+' >>';
 let pdf='%PDF-1.4\n';const offsets=[0];objs.forEach((o,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});const start=pdf.length;pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';return Uint8Array.from(pdf,c=>c.charCodeAt(0));
}
if(typeof module!=='undefined'&&module.exports)module.exports={generate,generateOS,serviceOrderLines};
else root.EP_SUMMARY={generate,generateOS,serviceOrderLines};
})(typeof window==='undefined'?globalThis:window);
