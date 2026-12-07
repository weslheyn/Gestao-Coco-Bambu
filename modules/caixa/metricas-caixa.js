/* Dashboard de quantidades do Caixa. Somente exportação; não acessa nem altera registros. */
(() => {
  const cats={dobra:"Dobras",folga:"Folgas",freelance:"Freelances",estaff:"ESTAFF"};
  const days=["SEG","TER","QUA","QUI","SEX","SÁB","DOM"];
  const distinct=a=>[...new Set(a)];
  const sorted=a=>distinct(a).sort((x,y)=>x.localeCompare(y,"pt-BR"));
  const iso=v=>{const s=String(v||"").slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))?s:"";};
  const serial=s=>s?Math.round(Date.parse(s+"T00:00:00Z")/86400000)+25569:0;
  const fromSerial=n=>new Date((n-25569)*86400000).toISOString().slice(0,10);
  const br=s=>s.split("-").reverse().join("/");
  const monday=n=>n-((n-2)%7+7)%7;
  const monthStart=n=>serial(fromSerial(n).slice(0,7)+"-01");
  const nextMonth=n=>{const d=new Date((monthStart(n)-25569)*86400000);d.setUTCMonth(d.getUTCMonth()+1);return Math.round(d.getTime()/86400000)+25569;};
  const norm=s=>String(s||"").trim().replace(/\s+/g," ").toLocaleUpperCase("pt-BR");
  function preparar(registros,funcaoDe){
    const roles=new Map(),sectors=new Map();
    const canonical=(map,s)=>{const k=s.normalize("NFD").replace(/[\u0300-\u036f]/g,"");if(!map.has(k))map.set(k,s);return map.get(k);};
    return registros.filter(x=>cats[x.categoria]).map(x=>{
      const f=x.estaff?.caixa_estaff_fechamentos;
      const servico=iso(x.estaff?.data_servico)||iso(x.data_documento)||iso(x.data_operacional);
      const competencia=iso(f?.periodo_fim)||iso(x.data_operacional)||servico;
      return {categoria:cats[x.categoria],
        funcao:canonical(roles,norm(x.estaff?.funcao||funcaoDe(x))||"SEM FUNÇÃO CADASTRADA"),
        setor:canonical(sectors,norm(x.estaff?.setor||x.setor||x.dados_extraidos?.setor)||"SEM SETOR CADASTRADO"),
        servico,competencia,mes:competencia.slice(0,7),dia:serial(servico)};
    });
  }
  function adicionar(excel,registros,funcaoDe,opcoes={}){
    const data=preparar(registros,funcaoDe);
    const m=excel.addWorksheet("MÉTRICAS",{views:[{state:"frozen",ySplit:5,showGridLines:false,zoomScale:80}]});
    const base=excel.addWorksheet("BASE MÉTRICAS",{state:"hidden"});base.state="hidden";
    const roles=sorted(data.map(x=>x.funcao)),sectors=sorted(data.map(x=>x.setor));
    const color={brown:"FF492610",gold:"FFE8C679",goldPale:"FFF8E8BF",cream:"FFF2EADD",teal:"FF007E83",tealPale:"FFE7F4F3",white:"FFFFFFFF",text:"FF33251F",muted:"FF766A60",line:"FFE9E1D8"};
    const last=Math.max(2,data.length+1),roleEnd=Math.max(2,roles.length+1);
    const q="'MÉTRICAS'!",b="'BASE MÉTRICAS'!";
    const range=c=>b+"$"+c+"$2:$"+c+"$"+last;
    const rr=c=>b+"$"+c+"$2:$"+c+"$"+roleEnd;
    const fill=(c,v)=>c.fill={type:"pattern",pattern:"solid",fgColor:{argb:v}};
    const cell=(r,c,v,style={})=>{const x=m.getCell(r,c);x.value=v;fill(x,style.bg||color.white);x.font={name:"Calibri",size:style.size||12,bold:!!style.bold,color:{argb:style.fg||color.text}};x.alignment={vertical:"middle",horizontal:style.align||"left",wrapText:!!style.wrap,indent:style.indent||0};if(style.num)x.numFmt=style.num;return x;};
    const merge=(r,a,z,v,style)=>{m.mergeCells(r,a,r,z);return cell(r,a,v,style);};
    const F=(formula,result)=>({formula,result});
    const reference=serial(iso(opcoes.referencia))||Math.max(0,...data.map(x=>serial(x.competencia)||x.dia))||serial(new Date().toISOString().slice(0,10));
    const mode=opcoes.periodo==="hoje"?"Dia":opcoes.periodo==="semana"?"Semana":"Mês";
    const dates=[reference,...data.flatMap(x=>[x.dia,serial(x.competencia)]),serial(iso(opcoes.inicio)),serial(iso(opcoes.fim))].filter(n=>n>0);
    const lo=Math.min(...dates),hi=Math.max(...dates);
    // Every calendar day in the exported interval, including service dates before competence.
    const refs=Array.from({length:hi-lo+1},(_,i)=>lo+i);
    const refText=br(fromSerial(reference));
    const months=distinct(refs.map(monthStart));
    const monthText=n=>fromSerial(n).slice(5,7)+"/"+fromSerial(n).slice(0,4);
    const weekOptions=Array.from({length:6},(_,i)=>(i+1)+"ª semana");
    const defaultWeek=Math.floor((monday(reference)-monday(monthStart(reference)))/7)+1;
    const weeksInMonth=Math.ceil((nextMonth(reference)-monday(monthStart(reference)))/7);
    const start=mode==="Dia"?reference:mode==="Semana"?monday(reference):monday(monthStart(reference));
    const month=monthStart(reference),next=nextMonth(reference);
    const bucket=x=>{
      if(!x.dia)return mode==="Mês"&&x.mes===fromSerial(month).slice(0,7)?7:0;
      if(mode==="Dia")return x.dia===reference?1:0;
      if(mode==="Semana")return x.dia>=start&&x.dia<start+7?x.dia-start+1:0;
      if(x.mes!==fromSerial(month).slice(0,7))return 0;
      const k=Math.floor((x.dia-start)/7)+1;
      return k>=1&&k<=6&&start+(k-1)*7<next?k:7;
    };
    const included=data.filter(x=>bucket(x)>0);
    const count=(role,k)=>included.filter(x=>(!role||x.funcao===role)&&(!k||bucket(x)===k)).length;
    const stats=roles.map((name,i)=>({name,i,n:count(name)})).sort((a,b)=>b.n-a.n||a.i-b.i);
    const headers=Array.from({length:7},(_,i)=>mode==="Dia"?(i===0?refText:""):mode==="Semana"?days[i]+" "+br(fromSerial(start+i)).slice(0,5):i===6?(count(null,7)?"Outras datas":""):start+i*7<next?(i+1)+"ª SEM "+br(fromSerial(start+i*7)).slice(0,5):"");
    m.columns=[{width:39},...Array.from({length:7},()=>({width:11})),{width:13},{width:3},...Array.from({length:8},()=>({width:10}))];
    // A:I matrix; K:R charts. Month and week explicitly selected; Dia uses the day filter.
    m.getRow(1).height=36;m.getRow(2).height=23;m.getRow(3).height=9;
    merge(1,1,18,"COCO BAMBU RECREIO  |  QUANTIDADE DE REFORÇOS POR FUNÇÃO",{bg:color.brown,fg:color.white,size:22,bold:true,align:"center"});
    merge(2,1,18,"MÉTRICAS OPERACIONAIS  •  DOBRAS  /  FOLGAS  /  FREELANCES  /  ESTAFF",{bg:color.brown,fg:color.gold,size:12,align:"center"});
    const filters=[
      {cols:[1,1],label:"PERÍODO",value:mode,options:["Dia","Semana","Mês"],list:"P"},
      {cols:[2,3],label:"MÊS",value:monthText(month),options:months.map(monthText),list:"X"},
      {cols:[4,6],label:"SEMANA DO MÊS",value:weekOptions[defaultWeek-1],options:weekOptions,list:"V"},
      {cols:[7,8],label:"DIA (MODO DIA)",value:refText,options:refs.map(n=>br(fromSerial(n))),list:"Q"},
      {cols:[9,11],label:"CATEGORIA",value:"Todas",options:["Todas",...Object.values(cats)],list:"R"},
      {cols:[12,14],label:"SETOR",value:"Todos",options:["Todos",...sectors],list:"S"},
      {cols:[15,18],label:"FUNÇÃO",value:"Todas",options:["Todas",...roles],list:"T"}
    ];
    m.getRow(4).height=19;m.getRow(5).height=29;
    for(const [i,f] of filters.entries()){
      const [a,z]=f.cols;const style={bg:color.cream,fg:color.brown,bold:true,align:"center",size:10};
      if(a===z)cell(4,a,f.label,style);else merge(4,a,z,f.label,style);
      const style2={bg:color.goldPale,bold:true,align:"center",size:13};
      const c=a===z?cell(5,a,f.value,style2):merge(5,a,z,f.value,style2);
      f.options.forEach((v,j)=>base.getCell(f.list+(j+2)).value=v);
      const name="METRICAS_LISTA_"+i;
      excel.definedNames.add(b+"$"+f.list+"$2:$"+f.list+"$"+(f.options.length+1),name);
      c.dataValidation={type:"list",allowBlank:false,formulae:[i===2?"OFFSET("+name+",0,0,METRICAS_QTD_SEMANAS,1)":name],showErrorMessage:true,errorStyle:"stop",errorTitle:"Filtro inválido",error:"Escolha uma opção da lista."};
    }
    refs.forEach((v,i)=>base.getCell("U"+(i+2)).value=v);
    months.forEach((v,i)=>base.getCell("Y"+(i+2)).value=v);
    excel.definedNames.add(b+"$W$7","METRICAS_QTD_SEMANAS");
    // Lookup avoids locale-dependent DATEVALUE parsing.
    base.getCell("W2").value=F("IFERROR(INDEX($U$2:$U$"+(refs.length+1)+",MATCH("+q+"$G$5,$Q$2:$Q$"+(refs.length+1)+",0)),"+reference+")",reference);
    base.getCell("W3").value=F("IFERROR(INDEX($Y$2:$Y$"+(months.length+1)+",MATCH("+q+"$B$5,$X$2:$X$"+(months.length+1)+",0)),"+month+")",month);
    base.getCell("W4").value=F("DATE(YEAR(W3),MONTH(W3)+1,1)",next);
    base.getCell("W7").value=F("ROUNDUP((W4-(W3-WEEKDAY(W3,2)+1))/7,0)",weeksInMonth);
    base.getCell("W8").value=F("IFERROR(MATCH("+q+"$D$5,$V$2:$V$7,0),0)",defaultWeek);
    base.getCell("W9").value=F("IF(AND(W8>=1,W8<=W7),1,0)",1);
    base.getCell("W5").value=F('IF('+q+'$A$5="Dia",W2,IF('+q+'$A$5="Semana",IF(W9=1,W3-WEEKDAY(W3,2)+1+7*(W8-1),0),W3-WEEKDAY(W3,2)+1))',start);
    base.getCell("W6").value=F('IF('+q+'$A$5="Dia",1,IF('+q+'$A$5="Semana",7,ROUNDUP((W4-W5)/7,0)))',mode==="Dia"?1:mode==="Semana"?7:Math.ceil((next-start)/7));
    ["Categoria","Função","Setor","Data do serviço","Competência","Incluído","Faixa"].forEach((t,i)=>base.getCell(1,i+1).value=t);
    data.forEach((x,i)=>{
      const r=i+2,n=bucket(x);
      [x.categoria,x.funcao,x.setor,x.dia,serial(x.competencia)].forEach((v,j)=>base.getCell(r,j+1).value=v);
      base.getCell("F"+r).value=F('IF(AND(OR('+q+'$I$5="Todas",A'+r+'='+q+'$I$5),OR('+q+'$L$5="Todos",C'+r+'='+q+'$L$5),OR('+q+'$O$5="Todas",B'+r+'='+q+'$O$5)),IF('+q+'$A$5="Mês",IF(AND(E'+r+'>=$W$3,E'+r+'<$W$4),1,0),IF(AND($W$5>0,D'+r+'>0,D'+r+'>=$W$5,D'+r+'<$W$5+$W$6),1,0)),0)',n?1:0);
      base.getCell("G"+r).value=F('IF(F'+r+'=0,0,IF('+q+'$A$5="Mês",IF(AND(D'+r+'>=$W$5,D'+r+'<$W$5+7*$W$6),INT((D'+r+'-$W$5)/7)+1,7),D'+r+'-$W$5+1))',n);
    });
    // Exact match for role strings containing Excel wildcard symbols.
    const exact=s=>'SUBSTITUTE(SUBSTITUTE(SUBSTITUTE('+s+',"~","~~"),"*","~*"),"?","~?")';
    const cnt=(role,k)=>"COUNTIFS("+range("F")+",1"+(role?","+range("B")+","+exact(role):"")+(k?","+range("G")+","+k:"")+")";
    roles.forEach((name,i)=>{
      const r=i+2;base.getCell("J"+r).value=name;
      base.getCell("K"+r).value=F(cnt("J"+r),count(name));
      base.getCell("L"+r).value=F("RANK(K"+r+",$K$2:$K$"+roleEnd+",0)+COUNTIF($K$2:K"+r+",K"+r+")-1",stats.findIndex(x=>x.name===name)+1);
    });
    m.getRow(6).height=21;
    const fmtData=x=>'TEXT('+x+',"dd/mm")&"/"&YEAR('+x+')';
    const w5=b+'$W$5';
    const statusFormula='IF(A5="Dia","Dia: "&G5,IF(A5="Semana",IF('+b+'$W$9=0,"Semana inválida para o mês. Selecione outra semana.",D5&" — "&'+fmtData(w5)+'&" a "&'+fmtData(w5+'+6')+'),"Mês: "&B5))&"  |  Selecione os filtros acima."';
    merge(6,1,18,F(statusFormula,(mode==="Dia"?"Dia: "+refText:mode==="Semana"?weekOptions[defaultWeek-1]+" — "+br(fromSerial(start))+" a "+br(fromSerial(start+6)):"Mês: "+monthText(month))+"  |  Selecione os filtros acima."),{fg:color.muted,size:11,align:"center"});
    m.getRow(7).height=8;m.getRow(8).height=27;
    merge(8,1,9,F('"DETALHAMENTO POR FUNÇÃO  —  "&UPPER(I5)',"DETALHAMENTO POR FUNÇÃO  —  TODAS"),{bg:color.brown,fg:color.white,bold:true,size:14,indent:1});
    merge(8,11,18,"REFORÇOS POR PERÍODO E FUNÇÃO",{bg:color.brown,fg:color.white,bold:true,size:14,indent:1});
    m.getRow(9).height=34;
    cell(9,1,"FUNÇÃO",{bg:color.cream,bold:true,indent:1});
    const w=b+"$W$";
    for(let i=0;i<7;i++){
      const k=i+1,formula='IF($A$5="Dia",'+(i===0?'$G$5':'""')+',IF($A$5="Semana",IF('+w+'9=0,"","'+days[i]+' "&TEXT('+w+'5+'+i+',"dd/mm")),'+(i===6?'IF('+cnt(null,7)+'>0,"Outras datas","")':'IF('+k+'<='+w+'6,"'+k+'ª SEM "&TEXT('+w+'5+'+(i*7)+',"dd/mm"),"")')+'))';
      cell(9,i+2,F(formula,headers[i]),{bg:color.cream,bold:true,align:"center",size:11,wrap:true});
    }
    cell(9,9,"TOTAL",{bg:color.gold,bold:true,align:"center"});
    const first=10,end=first+Math.max(1,roles.length)-1,total=end+1;
    const col=i=>"BCDEFGH"[i];
    for(let r=first;r<=end;r++){
      const s=stats[r-first],has=s?.n>0,rank=r-first+1;
      const idx='MATCH('+rank+','+rr("L")+',0)';
      const label='IFERROR(IF(INDEX('+rr("K")+','+idx+')>0,INDEX('+rr("J")+','+idx+'),""),"")';
      m.getRow(r).height=Math.max(24,roles.some(v=>v.length>37)?34:24);
      cell(r,1,F(label,has?s.name:""),{bold:true,indent:1,wrap:true,bg:r%2?color.white:"FFFAF8F5"});
      for(let i=0;i<7;i++){
        const f='IF(OR($A'+r+'="",'+col(i)+'$9=""),"",'+cnt("$A"+r,i+1)+')';
        cell(r,i+2,F(f,has&&headers[i]?count(s.name,i+1):""),{align:"center",size:13,bold:true,num:"0"});
      }
      cell(r,9,F('IF(A'+r+'="","",SUM(B'+r+':H'+r+'))',has?s.n:""),{bg:color.goldPale,bold:true,align:"center",size:14,num:"0"});
    }
    m.getRow(total).height=30;
    cell(total,1,"TOTAL",{bg:color.gold,bold:true,indent:1,size:13});
    for(let i=0;i<7;i++)cell(total,i+2,F('IF('+col(i)+'9="","",SUM('+col(i)+first+':'+col(i)+end+'))',headers[i]?count(null,i+1):""),{bg:color.tealPale,bold:true,align:"center",size:14,num:"0"});
    cell(total,9,F("SUM(I"+first+":I"+end+")",included.length),{bg:color.gold,bold:true,align:"center",size:16,num:"0"});
    // Positive counts acquire progressively darker teal. No worksheet gridlines.
    if(typeof m.addConditionalFormatting==="function"){
      const ref="B"+first+":H"+end;
      m.addConditionalFormatting({ref,rules:[
        {type:"expression",priority:1,stopIfTrue:true,formulae:["AND(ISNUMBER(B"+first+"),B"+first+">=MAX($B$"+first+":$H$"+end+")*0.75,B"+first+">0)"],style:{fill:{type:"pattern",pattern:"solid",bgColor:{argb:"FF007E83"}},font:{color:{argb:color.white},bold:true}}},
        {type:"expression",priority:2,stopIfTrue:true,formulae:["AND(ISNUMBER(B"+first+"),B"+first+">0,B"+first+">=MAX($B$"+first+":$H$"+end+")*0.35)"],style:{fill:{type:"pattern",pattern:"solid",bgColor:{argb:"FF8CD0CE"}}}},
        {type:"expression",priority:3,stopIfTrue:true,formulae:["AND(ISNUMBER(B"+first+"),B"+first+">0)"],style:{fill:{type:"pattern",pattern:"solid",bgColor:{argb:"FFD3EEEC"}}}},
        {type:"expression",priority:4,formulae:["AND(ISNUMBER(B"+first+"),B"+first+"=0)"],style:{fill:{type:"pattern",pattern:"solid",bgColor:{argb:"FFF2F8F7"}}}}
      ]});
    }
    const chartBottom=Math.max(24,Math.min(total,32));
    const note=Math.max(total+2,chartBottom+2);
    merge(note,1,18,"1 lançamento = 1 reforço/diária. Gráfico: cinco funções com maior quantidade; tabela: todas as funções do filtro.",{fg:color.muted,size:11,indent:1});
    merge(note+1,1,18,"ESTAFF: mês de competência pelo fim do fechamento; semana e dia pela data do serviço. Dados limitados ao arquivo exportado.",{fg:color.muted,size:10,indent:1});
    if(sectors.length===1&&sectors[0]==="SEM SETOR CADASTRADO")merge(note+2,1,18,"Setor não informado na base exportada. Use a função para detalhar os reforços.",{fg:color.muted,size:10,indent:1});
    const maxSize=Math.max(1,Math.min(5,roles.length)),palette=["007E83","C66A32","D9A42E","526D88","8C615A"];
    // Chart data references the matrix directly; Excel recalculates it after every filter.
    const chart={title:"Cinco funções com maior quantidade",kind:"col",labelRef:"B9:H9",labels:headers,
      series:Array.from({length:maxSize},(_,i)=>({name:stats[i]?.n?stats[i].name:"",nameRef:"A"+(first+i),valueRef:"B"+(first+i)+":H"+(first+i),values:headers.map((h,j)=>stats[i]?.n&&h?count(stats[i].name,j+1):null),color:palette[i]})),
      anchor:[10,9,18,chartBottom]};
    m.pageSetup={orientation:"landscape",paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,showGridLines:false};
    return {sheetId:m.id,charts:[chart]};
  }
  const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const relNS="http://schemas.openxmlformats.org/package/2006/relationships",rNS="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const abs=s=>s.replace(/([A-Z]+)([0-9]+)/g,"$$$1$$$2");
  const ref=s=>esc("'MÉTRICAS'!"+abs(s));
  function chartXml(o){
    const labels=o.labels.map((v,i)=>v?'<c:pt idx="'+i+'"><c:v>'+esc(v)+'</c:v></c:pt>':"").join("");
    const series=o.series.map((s,i)=>{
      const vals=s.values.map((v,j)=>v===null?"":'<c:pt idx="'+j+'"><c:v>'+Number(v)+'</c:v></c:pt>').join("");
      return '<c:ser><c:idx val="'+i+'"/><c:order val="'+i+'"/><c:tx><c:strRef><c:f>'+ref(s.nameRef)+'</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>'+esc(s.name)+'</c:v></c:pt></c:strCache></c:strRef></c:tx><c:spPr><a:solidFill><a:srgbClr val="'+s.color+'"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr><c:cat><c:strRef><c:f>'+ref(o.labelRef)+'</c:f><c:strCache><c:ptCount val="'+o.labels.length+'"/>'+labels+'</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>'+ref(s.valueRef)+'</c:f><c:numCache><c:formatCode>0</c:formatCode><c:ptCount val="'+s.values.length+'"/>'+vals+'</c:numCache></c:numRef></c:val></c:ser>';
    }).join("");
    return xml+'<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="'+rNS+'"><c:lang val="pt-BR"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="pt-BR" sz="1200" b="1"/><a:t>'+esc(o.title)+'</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>'+series+'<c:gapWidth val="75"/><c:overlap val="0"/><c:axId val="100001"/><c:axId val="100002"/></c:barChart><c:catAx><c:axId val="100001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="100002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="100002"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E8E2DA"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="100001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx></c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="0"/><c:dispBlanksAs val="gap"/><c:showDLblsOverMax val="0"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="E9E1D8"/></a:solidFill></a:ln></c:spPr></c:chartSpace>';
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
