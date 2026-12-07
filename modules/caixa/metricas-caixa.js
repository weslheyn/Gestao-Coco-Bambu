/* Dashboard gerencial da exportação do Caixa. Sem consultas ou alterações no banco. */
(() => {
  const categorias = {dobra:"Dobras", folga:"Folgas", freelance:"Freelances", estaff:"ESTAFF"};
  const dias = ["Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado","Domingo"];
  const moeda = '"R$" #,##0.00';
  const marrom = "FF994600", claro = "FFFFEFE1", cinza = "FFF4F4F4";
  const fmt = d => d.split("-").reverse().join("/");
  const iso = d => d.toISOString().slice(0,10);
  const date = v => {const s=String(v||"").slice(0,10); return /^\d{4}-\d{2}-\d{2}$/.test(s)?s:"";};
  const semana = d => {
    if(!d)return "Sem data";
    const a=new Date(d+"T12:00:00Z");a.setUTCDate(a.getUTCDate()-(a.getUTCDay()+6)%7);
    const b=new Date(a);b.setUTCDate(b.getUTCDate()+6);
    return iso(a)+"|"+iso(b);
  };
  const labelSemana = s => s==="Sem data"?s:s.split("|").map(fmt).join(" a ");
  const nomeFuncao = s => String(s||"").trim().replace(/\s+/g," ").toLocaleUpperCase("pt-BR")||"SEM FUNÇÃO CADASTRADA";
  const normal = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const sum = a => Math.round(a.reduce((n,x)=>n+x.valor,0)*100)/100;
  const distinct = a => [...new Set(a)];
  function preparar(registros, funcaoDe) {
    const funcoes = new Map();
    return registros.filter(x=>categorias[x.categoria]).map(x=>{
      const fechamento=x.estaff?.caixa_estaff_fechamentos;
      const servico=date(x.estaff?.data_servico||x.data_documento)||date(x.data_operacional);
      const competencia=date(fechamento?.periodo_fim)||date(x.data_operacional)||servico;
      const f=nomeFuncao(x.estaff?x.estaff.funcao:funcaoDe(x)),k=normal(f);
      if(!funcoes.has(k))funcoes.set(k,f);
      const s=fechamento&&date(fechamento.periodo_inicio)&&date(fechamento.periodo_fim)
        ?date(fechamento.periodo_inicio)+"|"+date(fechamento.periodo_fim):semana(servico);
      return {categoria:categorias[x.categoria],funcao:funcoes.get(k),mes:competencia.slice(0,7)||"Sem data",
        semana:s,dia:servico?dias[(new Date(servico+"T12:00:00Z").getUTCDay()+6)%7]:"Sem data",
        valor:Number(x.valor_extraido)||0};
    });
  }
  function adicionar(excel, registros, funcaoDe) {
    const data=preparar(registros,funcaoDe),m=excel.addWorksheet("MÉTRICAS",{views:[{state:"frozen",ySplit:4,showGridLines:false}]});
    const base=excel.addWorksheet("BASE MÉTRICAS",{state:"hidden"});
    base.state="hidden";
    const roles=distinct(data.map(x=>x.funcao)).sort((a,b)=>a.localeCompare(b,"pt-BR"));
    const months=distinct(data.map(x=>x.mes)).sort(),weeks=distinct(data.map(x=>x.semana)).sort();
    const weekdays=[...dias,...(data.some(x=>x.dia==="Sem data")?["Sem data"]:[])];
    const cats=Object.values(categorias);
    const last=Math.max(2,data.length+1);
    base.addRow(["Categoria","Função","Mês de competência","Semana","Dia do serviço","Valor","Incluído no filtro"]);
    for(const [i,x] of data.entries()){
      const r=i+2;
      base.addRow([x.categoria,x.funcao,x.mes,labelSemana(x.semana),x.dia,x.valor,
        {formula:"IF(AND(OR('MÉTRICAS'!$A$4=\"Todas\",A"+r+"='MÉTRICAS'!$A$4),OR('MÉTRICAS'!$D$4=\"Todos\",C"+r+"='MÉTRICAS'!$D$4),OR('MÉTRICAS'!$G$4=\"Todas\",D"+r+"='MÉTRICAS'!$G$4),OR('MÉTRICAS'!$J$4=\"Todos\",E"+r+"='MÉTRICAS'!$J$4)),1,0)",result:1}]);
    }
    base.getColumn(6).numFmt=moeda;
    const ranges=Object.fromEntries("ABCDEFG".split("").map(c=>[c,"'BASE MÉTRICAS'!$"+c+"$2:$"+c+"$"+last]));
    const criteria=(...pairs)=>[ranges.G,"1",...pairs.flatMap(([c,v])=>[ranges[c],v])].join(",");
    const formula=(r,c,f,result,monetario=false)=>{const cell=m.getCell(r,c);cell.value={formula:f,result};if(monetario)cell.numFmt=moeda;};
    const calc=(r,c,sample,pairs,cost=false)=>formula(r,c,(cost?"SUMIFS("+ranges.F+",":"COUNTIFS(")+criteria(...pairs)+")",cost?sum(sample):sample.length,cost);
    const fill=(cell,color)=>cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:color}};
    const faixa=(r,a,b,header=false)=>{
      m.getRow(r).height=header?23:19;
      for(let c=a;c<=b;c++){const cell=m.getCell(r,c);fill(cell,header?marrom:(r%2?cinza:"FFFFFFFF"));cell.font={name:"Calibri",size:11,bold:header,color:{argb:header?"FFFFFFFF":"FF222222"}};cell.alignment={vertical:"middle",horizontal:c===a?"left":"right",wrapText:false};}
    };
    const merge=(r,a,b,t)=>{m.mergeCells(r,a,r,b);m.getCell(r,a).value=t;};
    const section=(r,a,b,t)=>{merge(r,a,b,t);faixa(r,a,b,true);m.getCell(r,a).alignment={horizontal:"left",vertical:"middle"};};
    m.columns=Array.from({length:12},(_,i)=>({width:i===0?33:14}));
    section(1,1,12,"GESTÃO COCO BAMBU | MÉTRICAS DE REFORÇO DE PESSOAL");
    merge(2,1,12,"Coco Bambu Recreio • Filtros atuam em todas as tabelas e gráficos desta aba.");
    const filtros=[{col:1,range:[1,3],titulo:"CATEGORIA",options:["Todas",...cats]},
      {col:4,range:[4,6],titulo:"MÊS DE COMPETÊNCIA",options:["Todos",...months]},
      {col:7,range:[7,9],titulo:"SEMANA",options:["Todas",...weeks.map(labelSemana)]},
      {col:10,range:[10,12],titulo:"DIA DA SEMANA",options:["Todos",...weekdays]}];
    filtros.forEach((f,i)=>{
      section(3,...f.range,f.titulo);merge(4,...f.range,f.options[0]);
      const c=m.getCell(4,f.col);fill(c,"FFFFE0B2");c.font={name:"Calibri",size:12,bold:true,color:{argb:"FF713800"}};c.alignment={horizontal:"center",vertical:"middle"};
      const col=8+i,letter="HIJK"[i];f.options.forEach((v,j)=>base.getCell(j+2,col).value=v);
      const name="METRICAS_FILTRO_"+i;
      excel.definedNames.add("'BASE MÉTRICAS'!$"+letter+"$2:$"+letter+"$"+(f.options.length+1),name);
      c.dataValidation={type:"list",allowBlank:false,formulae:[name],showErrorMessage:true,errorTitle:"Filtro inválido",error:"Selecione uma opção da lista."};
    });
    m.getRow(4).height=26;
    merge(5,1,12,"Use as listas acima. Semanas de segunda a domingo; ESTAFF contabilizado no mês do fim do fechamento. Vales não fazem parte desta análise.");
    m.getCell("A5").font={name:"Calibri",size:10,color:{argb:"FF666666"}};
    section(7,1,4,"QUANTIDADE DE REFORÇOS / DIÁRIAS"); section(7,5,8,"CUSTO TOTAL");section(7,9,12,"CUSTO MÉDIO POR LANÇAMENTO");
    [[1,4],[5,8],[9,12]].forEach(([a,b])=>{merge(8,a,b,"");const c=m.getCell(8,a);fill(c,claro);c.font={name:"Calibri",size:20,bold:true,color:{argb:marrom}};c.alignment={horizontal:"center",vertical:"middle"};});
    m.getRow(8).height=33;
    calc(8,1,data,[]);calc(8,5,data,[],true);formula(8,9,"IFERROR(E8/A8,0)",data.length?sum(data)/data.length:0,true);
    section(11,1,3,"CATEGORIAS");section(11,5,7,"DIA DA SEMANA");section(11,9,12,"LEITURA DA MÉTRICA");
    ["Categoria","Quantidade","Custo (R$)"].forEach((v,i)=>m.getCell(12,i+1).value=v);
    ["Dia","Quantidade","Custo (R$)"].forEach((v,i)=>m.getCell(12,i+5).value=v);
    faixa(12,1,3,true);faixa(12,5,7,true);
    cats.forEach((v,i)=>{const r=13+i,s=data.filter(x=>x.categoria===v);m.getCell(r,1).value=v;calc(r,2,s,[["A","A"+r]]);calc(r,3,s,[["A","A"+r]],true);faixa(r,1,3);});
    weekdays.forEach((v,i)=>{const r=13+i,s=data.filter(x=>x.dia===v);m.getCell(r,5).value=v;calc(r,6,s,[["E","E"+r]]);calc(r,7,s,[["E","E"+r]],true);faixa(r,5,7);});
    merge(13,9,12,"1 lançamento = 1 diária/solicitação.");
    merge(14,9,12,"ESTAFF usa valor bruto (taxa incluída).");
    merge(15,9,12,"Dia da semana: data do serviço/documento.");
    merge(16,9,12,"Sem função: registros ainda sem cadastro.");
    merge(17,9,12,"Os filtros não alteram as demais abas.");
    merge(18,9,12,"Base limitada ao período exportado no site.");
    for(let i=13;i<=18;i++){m.getCell(i,9).font={name:"Calibri",size:10,color:{argb:"FF555555"}};}
    const start=70,end=Math.max(start,start+roles.length-1);
    section(68,1,12,"DETALHAMENTO POR FUNÇÃO | QUANTIDADE E VALOR POR CATEGORIA");
    const headers=["Função","Quantidade","Custo total","Custo médio","Dobras qtd.","Dobras R$","Folgas qtd.","Folgas R$","Freelances qtd.","Freelances R$","ESTAFF qtd.","ESTAFF R$"];
    headers.forEach((v,i)=>m.getCell(69,i+1).value=v);faixa(69,1,12,true);
    roles.forEach((v,i)=>{
      const r=start+i,s=data.filter(x=>x.funcao===v);m.getCell(r,1).value=v;
      calc(r,2,s,[["B","A"+r]]);calc(r,3,s,[["B","A"+r]],true);
      formula(r,4,"IFERROR(C"+r+"/B"+r+",0)",s.length?sum(s)/s.length:0,true);
      cats.forEach((cat,j)=>{const sub=s.filter(x=>x.categoria===cat),pairs=[["B","A"+r],["A",'"'+cat+'"']];calc(r,5+j*2,sub,pairs);calc(r,6+j*2,sub,pairs,true);});
      faixa(r,1,12);
    });
    const total=end+1;m.getCell(total,1).value="TOTAL";
    for(let c=2;c<=12;c++){const l="ABCDEFGHIJKL"[c-1];const sample=c>=5?data.filter(x=>x.categoria===cats[Math.floor((c-5)/2)]):data;const money=c===3||c===4||c>=6&&c%2===0;formula(total,c,c===4?"IFERROR(C"+total+"/B"+total+",0)":"SUM("+l+start+":"+l+end+")",c===4?(data.length?sum(data)/data.length:0):money?sum(sample):sample.length,money);}faixa(total,1,12,true);
    const ws=total+4,we=Math.max(ws,ws+weeks.length-1);
    section(ws-2,1,3,"EVOLUÇÃO POR SEMANA");["Semana","Quantidade","Custo (R$)"].forEach((v,i)=>m.getCell(ws-1,i+1).value=v);faixa(ws-1,1,3,true);
    weeks.forEach((v,i)=>{const r=ws+i,s=data.filter(x=>x.semana===v);m.getCell(r,1).value=labelSemana(v);calc(r,2,s,[["D","A"+r]]);calc(r,3,s,[["D","A"+r]],true);faixa(r,1,3);});
    // Ranking dinâmico (fórmulas tradicionais compatíveis com Excel 2019).
    const roleStats=roles.map((v,i)=>({v,i,q:data.filter(x=>x.funcao===v).length,c:sum(data.filter(x=>x.funcao===v))}));
    const ranks=(key)=>[...roleStats].sort((a,b)=>b[key]-a[key]||a.i-b.i);
    const qr=ranks("q"),cr=ranks("c");
    roleStats.forEach((x,i)=>{const r=start+i;formula(r,13,"RANK(B"+r+",$B$"+start+":$B$"+end+",0)+COUNTIF($B$"+start+":B"+r+",B"+r+")-1",qr.indexOf(x)+1);formula(r,14,"RANK(C"+r+",$C$"+start+":$C$"+end+",0)+COUNTIF($C$"+start+":C"+r+",C"+r+")-1",cr.indexOf(x)+1);});
    const top=Math.max(1,Math.min(10,roles.length));
    for(let i=0;i<top;i++){
      const r=i+2,n=i+1;
      for(const [sorted,rankCol,valCol,labelCol,outCol,key] of [[qr,"M","B",15,16,"q"],[cr,"N","C",17,18,"c"]]){
        const pick=sorted[i],idx="MATCH("+n+",$"+rankCol+"$"+start+":$"+rankCol+"$"+end+",0)",value="INDEX($"+valCol+"$"+start+":$"+valCol+"$"+end+","+idx+")";
        formula(r,labelCol,"IFERROR(IF("+value+">0,INDEX($A$"+start+":$A$"+end+","+idx+"),\"\"),\"\")",pick?.[key]>0?pick.v:"");
        formula(r,outCol,"IFERROR("+value+",0)",pick?.[key]||0,key==="c");
      }
    }
    for(let c=13;c<=18;c++)m.getColumn(c).hidden=true;
    m.pageSetup={orientation:"landscape",paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0};
    const read=(rows,filter)=>rows.map(v=>{const a=data.filter(x=>filter(x,v));return [a.length,sum(a)]});
    const catValues=read(cats,(x,v)=>x.categoria===v),dayValues=read(weekdays,(x,v)=>x.dia===v),weekValues=read(weeks,(x,v)=>x.semana===v);
    const chart=(title,kind,labelRef,valueRef,labels,values,money,anchor,color)=>({title,kind,labelRef,valueRef,labels,values,money,anchor,color});
    return {sheetId:m.id,charts:[
      chart("Custo por categoria","col","A13:A16","C13:C16",cats,catValues.map(x=>x[1]),true,[0,21,6,36],"994600"),
      chart("Quantidade por categoria","col","A13:A16","B13:B16",cats,catValues.map(x=>x[0]),false,[6,21,12,36],"BB792B"),
      chart("Funções com maior quantidade","bar","O2:O"+(top+1),"P2:P"+(top+1),qr.slice(0,top).map(x=>x.v),qr.slice(0,top).map(x=>x.q),false,[0,37,6,52],"BB792B"),
      chart("Funções com maior custo","bar","Q2:Q"+(top+1),"R2:R"+(top+1),cr.slice(0,top).map(x=>x.v),cr.slice(0,top).map(x=>x.c),true,[6,37,12,52],"994600"),
      chart("Quantidade por dia da semana","col","E13:E"+(12+weekdays.length),"F13:F"+(12+weekdays.length),weekdays,dayValues.map(x=>x[0]),false,[0,53,6,66],"BB792B"),
      chart("Custo por semana","col","A"+ws+":A"+we,"C"+ws+":C"+we,weeks.map(labelSemana),weekValues.map(x=>x[1]),true,[6,53,12,66],"994600")
    ]};
  }
  const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const relNS="http://schemas.openxmlformats.org/package/2006/relationships",rNS="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const abs=s=>s.replace(/([A-Z]+)([0-9]+)/g,"$$$1$$$2");
  const ref=s=>esc("'MÉTRICAS'!"+abs(s));
  function chartXml(o){
    const labelCache=o.labels.map((v,i)=>'<c:pt idx="'+i+'"><c:v>'+esc(v)+'</c:v></c:pt>').join("");
    const valueCache=o.values.map((v,i)=>'<c:pt idx="'+i+'"><c:v>'+Number(v||0)+'</c:v></c:pt>').join("");
    const n=Math.max(o.labels.length,o.values.length),ax=100001,ay=100002;
    const numFmt=o.money?'"R$" #,##0':'0',horizontal=o.kind==="bar";
    return xml+'<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="'+rNS+'"><c:lang val="pt-BR"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="pt-BR" sz="1200" b="1"/><a:t>'+esc(o.title)+'</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/><c:barChart><c:barDir val="'+o.kind+'"/><c:grouping val="clustered"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/><c:spPr><a:solidFill><a:srgbClr val="'+o.color+'"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr><c:cat><c:strRef><c:f>'+ref(o.labelRef)+'</c:f><c:strCache><c:ptCount val="'+n+'"/>'+labelCache+'</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>'+ref(o.valueRef)+'</c:f><c:numCache><c:formatCode>'+esc(numFmt)+'</c:formatCode><c:ptCount val="'+n+'"/>'+valueCache+'</c:numCache></c:numRef></c:val></c:ser><c:gapWidth val="70"/><c:axId val="'+ax+'"/><c:axId val="'+ay+'"/></c:barChart><c:catAx><c:axId val="'+ax+'"/><c:scaling><c:orientation val="'+(horizontal?"maxMin":"minMax")+'"/></c:scaling><c:delete val="0"/><c:axPos val="'+(horizontal?"l":"b")+'"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="'+ay+'"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="'+ay+'"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="'+(horizontal?"b":"l")+'"/><c:majorGridlines/><c:numFmt formatCode="'+esc(numFmt)+'" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="'+ax+'"/><c:crosses val="'+(horizontal?"max":"autoZero")+'"/><c:crossBetween val="between"/></c:valAx></c:plotArea><c:plotVisOnly val="0"/><c:dispBlanksAs val="gap"/><c:showDLblsOverMax val="0"/></c:chart></c:chartSpace>';
  }
  async function inserirGraficos(buffer,info,Zip){
    if(!Zip)throw Error("Biblioteca dos gráficos não carregada. Atualize a página.");
    const z=await Zip.loadAsync(buffer),sheet="xl/worksheets/sheet"+info.sheetId+".xml";
    const sheetXml=await z.file(sheet).async("string");
    if(/<drawing\b/.test(sheetXml))throw Error("A aba de métricas já possui um desenho.");
    const drawing="metricasDrawing",drawingPath="xl/drawings/"+drawing+".xml",drawRels="xl/drawings/_rels/"+drawing+".xml.rels";
    const sheetRels="xl/worksheets/_rels/sheet"+info.sheetId+".xml.rels";
    const rel=(id,type,target)=>'<Relationship Id="'+id+'" Type="'+rNS+'/'+type+'" Target="'+target+'"/>';
    const relations=items=>xml+'<Relationships xmlns="'+relNS+'">'+items.join("")+'</Relationships>';
    const marker=(tag,c,r)=>'<xdr:'+tag+'><xdr:col>'+c+'</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>'+r+'</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:'+tag+'>';
    const rid="rIdMetricasDrawing";
    const oldRels=z.file(sheetRels);
    z.file(sheetRels,oldRels?(await oldRels.async("string")).replace("</Relationships>",rel(rid,"drawing","../drawings/"+drawing+".xml")+"</Relationships>"):relations([rel(rid,"drawing","../drawings/"+drawing+".xml")]));
    z.file(sheet,sheetXml.replace("</worksheet>",'<drawing xmlns:r="'+rNS+'" r:id="'+rid+'"/></worksheet>'));
    const anchors=[],links=[],overrides=['<Override PartName="/'+drawingPath+'" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'];
    info.charts.forEach((o,i)=>{
      const n=i+1,chartName="metricasChart"+n,chartPath="xl/charts/"+chartName+".xml",id="rId"+n;
      z.file(chartPath,chartXml(o));links.push(rel(id,"chart","../charts/"+chartName+".xml"));
      overrides.push('<Override PartName="/'+chartPath+'" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>');
      const [c1,r1,c2,r2]=o.anchor;
      anchors.push('<xdr:twoCellAnchor>'+marker("from",c1,r1)+marker("to",c2,r2)+'<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="'+n+'" name="Gráfico '+n+'"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="'+rNS+'" r:id="'+id+'"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>');
    });
    z.file(drawingPath,xml+'<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'+anchors.join("")+'</xdr:wsDr>');
    z.file(drawRels,relations(links));
    const types=await z.file("[Content_Types].xml").async("string");
    z.file("[Content_Types].xml",types.replace("</Types>",overrides.join("")+"</Types>"));
    return z.generateAsync({type:"uint8array",compression:"DEFLATE"});
  }
  const api={preparar,adicionar,inserirGraficos};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(typeof window!=="undefined")window.CaixaMetricas=api;
})();
