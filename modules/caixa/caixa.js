const R=document.getElementById("caixaRoot"),BRL=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});let rows=[],tab="todos",periodo="hoje",selectedDate="",rangeStart="",rangeEnd="",coletas=[],vales=[],coletaSel=null;const cat={freelance:"Freelance",dobra:"Dobra",folga:"Compra de Folga",vale:"Vale"};
// Números dos recibos são mantidos nas tabelas específicas, não em caixa_lancamentos.
async function carregarNumerosRecibos(registros){
  const mapa=new Map();
  const categorias=[["caixa_freelances","freelance"],["caixa_dobras","dobra"],["caixa_folgas","folga"]];
  for(const [tabela,categoria] of categorias){
    const ids=new Set(registros.filter(x=>x.categoria===categoria).map(x=>x.id));
    if(!ids.size)continue;
    for(let inicio=0;;inicio+=1000){
      const {data,error}=await sb.from(tabela).select("lancamento_id,numero_recibo").order("criado_em",{ascending:false}).range(inicio,inicio+999);
      if(error){console.error("Consulta de recibos:",tabela,error);break;}
      for(const item of data||[])if(ids.has(item.lancamento_id))mapa.set(item.lancamento_id,item.numero_recibo);
      if(!data||data.length<1000)break;
    }
  }
  return mapa;
}
let efetivos=new Map();
const chaveNome=n=>String(n||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9 ]/g," ").replace(/\s+/g," ").trim();
function funcaoDe(x){if(x.categoria==="freelance" && x.dados_extraidos?.funcao)return String(x.dados_extraidos.funcao).trim();const nome=chaveNome(x.colaborador_nome_extraido);const chave=(nome==="YTALO GABRIEL PINTO DE SOUZA"||nome==="ITALO GABRIEL PINTO DE SOUZA")?"YTALO GABRIEL PINTO DE SOUZA":nome;const aliases={"WALLYSON FERNANDES DA SILVA":"WALLYSON FERNANDES SILVA","MARLON SILVA ACCIOLY DE SOUZA":"MARLON DA SILVA ACCIOLY DE SOUZA","JOSE EMERSOM DA SILVA":"JOSE EMERSON DA SILVA","MONIQUE DE SOUZA MIRANDA":"MONIQUE DE SOUZA MIRANDA LUIZ"};return efetivos.get(aliases[chave]||chave)||"";}
async function carregarEfetivos(){
 const {data,error}=await sb.from("caixa_efetivos").select("nome,nome_chave,funcao").order("nome");
 if(error){console.error("Cadastro efetivos:",error);return;}
 efetivos=new Map((data||[]).map(x=>[x.nome_chave,x.funcao]));
}
async function importarEfetivos(){
 const file=document.createElement("input");file.type="file";file.accept=".xlsx,.xls,.csv";
 file.onchange=async()=>{
  if(!file.files?.length)return;
  try{
   const wb=XLSX.read(await file.files[0].arrayBuffer(),{type:"array"});
   const ws=wb.Sheets[wb.SheetNames[0]];
   const linhas=XLSX.utils.sheet_to_json(ws,{header:1,defval:""});
   const indice=linhas.findIndex(l=>l.some(v=>/^(nome|colaborador|nome completo)$/i.test(String(v).trim()))&&l.some(v=>/^(função|funcao|cargo)$/i.test(String(v).trim())));
   if(indice<0)throw Error("A primeira aba precisa conter as colunas NOME e FUNÇÃO (ou CARGO).");
   const cab=linhas[indice].map(x=>chaveNome(x)),ni=cab.findIndex(x=>["NOME","COLABORADOR","NOME COMPLETO"].includes(x)),fi=cab.findIndex(x=>["FUNCAO","CARGO"].includes(x));
   const registros=new Map(),conflitos=[];
   for(const l of linhas.slice(indice+1)){
    const nome=String(l[ni]||"").trim(),funcao=String(l[fi]||"").trim(),key=chaveNome(nome);
    if(!key||!funcao)continue;
    if(registros.has(key)&&registros.get(key).funcao!==funcao)conflitos.push(nome);
    registros.set(key,{nome,nome_chave:key,funcao});
   }
   if(conflitos.length)throw Error("Funções conflitantes para: "+conflitos.slice(0,8).join(", ")+". Corrija a planilha.");
   const novos=[...registros.values()];
   if(!novos.length)throw Error("Nenhum colaborador válido encontrado.");
   const previa=novos.slice(0,6).map(x=>x.nome+" — "+x.funcao).join("\n");
   if(!confirm("IMPORTAÇÃO DE EFETIVOS\n\n"+novos.length+" colaboradores identificados.\n\n"+previa+"\n\nConfirmar inclusão/atualização? Os demais cadastros serão preservados."))return;
   for(let i=0;i<novos.length;i+=100){
    const {error}=await sb.from("caixa_efetivos").upsert(novos.slice(i,i+100),{onConflict:"nome_chave"});
    if(error)throw error;
   }
   await carregarEfetivos();render(window.caixaPerfil);
   alert(novos.length+" colaboradores importados/atualizados.");
  }catch(e){console.error("Importação efetivos:",e);alert("Importação não concluída: "+e.message);}
 };
 file.click();
}
let numerosRecibos=new Map();
function reciboDe(x){return numerosRecibos.get(x.id)||"—";}
function od(){let d=new Date(),p=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"}).formatToParts(d),g=t=>p.find(x=>x.type===t)?.value;if(+g("hour")<2)d=new Date(Date.now()-86400000);return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo"}).format(d)}const sum=a=>a.reduce((s,x)=>s+Number(x.valor_extraido||0),0);function card(title,a,icon,color){return '<div class="card"><div class="ci '+color+'">'+icon+'</div><div><small>'+title+'</small><em>'+a.length+' lançamentos</em><strong>'+BRL.format(sum(a))+'</strong></div></div>'}function nav(i,t,active=false){return '<a class="'+(active?"active":"")+'" href="'+(t==="Início"?"../../index.html":"#")+'"><span class="ico">'+i+'</span>'+t+'</a>'}function render(p){const today=selectedDate||od(),month=today.slice(0,7),periodRows=rows.filter(x=>inPeriod(x.data_operacional)),day=periodRows,mon=rows.filter(x=>String(x.data_operacional).startsWith(month)),f=(a,c)=>a.filter(x=>x.categoria===c),mn=new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric"}).format(new Date(today+"T12:00:00"));R.innerHTML='<div class="cx-shell"><aside class="cx-side"><div class="cx-brand"><img src="https://www.nicepng.com/png/detail/497-4975041_incio-coco-bambu-logo-png.png"></div>'+nav("⌂","Início")+ '<div class="sec">MÓDULOS</div>'+nav("⚠","Falhas Operacionais")+nav("♧","Delivery")+nav("▣","Caixa",true)+nav("♨","Salão")+nav("♨","Cozinha")+nav("◎","RH")+nav("▥","Relatórios")+nav("▣","Eventos")+'<div class="sec">GESTÃO</div>'+nav("▦","Mapeamento do Salão")+nav("▣","Escalas")+nav("♧","Colaboradores")+nav("♧","Férias")+nav("♧","Uniformes")+'<div class="sec">CONFIGURAÇÕES</div>'+nav("♧","Usuários")+(p.perfil==="administrador"?'<a href="usuarios-telegram.html"><span class="ico">♧</span>Usuários Telegram</a>':"")+nav("▦","Unidades")+nav("?","Ajuda")+'</aside><main class="cx-main"><header class="cx-top"><div class="cx-user"><div class="unit">● &nbsp; Recreio - RJ⌄</div><span>♧</span><div class="avatar">'+((p.nome||p.email||"GE").slice(0,2).toUpperCase())+'</div><b>'+(p.nome||p.email)+'</b></div></header><div class="cx-content"><section class="hero"><div class="hero-icon">▣</div><div><h1>Caixa</h1><p>Controle de Freelances, Dobras, Compra de Folgas, Vales e ESTAFF</p></div></section><div class="period"><button data-period="hoje">Hoje</button><button data-period="semana">Semana</button><button data-period="mes">Mês</button><button data-period="personalizado">Personalizado</button><input id="datepick" class="datebox" type="date" value="'+today+'" style="'+(periodo==="personalizado"?"display:none":"")+'"><span id="rangeInputs" style="display:'+(periodo==="personalizado"?"inline-flex":"none")+' ;align-items:center;gap:6px;flex-wrap:wrap"><label style="font-size:11px">De <input id="rangeStart" type="date" class="datebox" value="'+(rangeStart||today)+'"></label><label style="font-size:11px">Até <input id="rangeEnd" type="date" class="datebox" value="'+(rangeEnd||today)+'"></label></span><button id="importEfetivos" class="export">⇧ &nbsp; Importar efetivos</button><button id="exportCsv" class="export">⇩ &nbsp; Exportar Excel</button></div><section class="cards cards-estaff-resumo">'+card("Freelances",f(day,"freelance"),"♧","blue")+card("Dobras",f(day,"dobra"),"↻","green")+card("Compra de Folgas",f(day,"folga"),"▣","orange")+card("Vales (recolhidos)",f(day,"vale"),"▭","purple")+'<div class="card" id="estaff-periodo"><div class="ci green">♧</div><div><small>ESTAFF</small><em>Consultando…</em><strong>—</strong></div></div>'+'<div class="card total" id="estaff-total-periodo"><div class="ci">$</div><div><small>Total no Período Selecionado</small><em>'+day.length+' lançamentos no período</em><strong>'+BRL.format(sum(day))+'</strong></div></div></section><h2 class="month-title">Resumo do Mês <span>('+mn+')</span></h2><section class="cards cards-estaff-resumo">'+card("Freelances",f(mon,"freelance"),"♧","blue")+card("Dobras",f(mon,"dobra"),"↻","green")+card("Compra de Folgas",f(mon,"folga"),"▣","orange")+card("Vales (recolhidos)",f(mon,"vale"),"▭","purple")+'<div class="card" id="estaff-mes"><div class="ci green">♧</div><div><small>ESTAFF</small><em>Consultando…</em><strong>—</strong></div></div>'+'<div class="card total" id="estaff-total-mes"><div class="ci">▣</div><div><small>Total Acumulado no Mês</small><em>'+mon.length+' lançamentos</em><strong>'+BRL.format(sum(mon))+'</strong></div></div></section><section class="workspace '+(tab==="vale"?"vales-mode":"")+'"><div class="left"><div class="tabs">'+[["todos","Lançamentos do Período"],["freelance","Freelances"],["dobra","Dobras"],["folga","Compra de Folgas"],["vale","Vales"],["estaff","ESTAFF"],["conf","Conferência"],["rel","Relatórios"]].map(x=>'<button data-tab="'+x[0]+'" class="'+(tab===x[0]?"on":"")+'">'+x[1]+'</button>').join("")+'</div><div class="tools"><input id="q" placeholder="⌕  Buscar por colaborador..."><select id="type"><option value="">Todos os tipos</option><option value="freelance">Freelance</option><option value="dobra">Dobra</option><option value="folga">Compra de Folga</option><option value="vale">Vale</option></select><select id="st"><option value="">Todos os status</option><option value="aguardando_conferencia">Aguardando conferência</option><option value="aprovado">Aprovado</option><option value="pago">Pago</option></select><button id="clear">⚑ &nbsp; Limpar filtros</button></div><div class="tablebox"><div id="tb"></div></div></div><aside class="detail" id="detail" hidden></aside></section></div></main></div>';document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render(p)});document.querySelectorAll("[data-period]").forEach(b=>{b.classList.toggle("on",b.dataset.period===periodo);b.onclick=()=>{periodo=b.dataset.period;if(periodo==="hoje")selectedDate=od();if(periodo==="personalizado"){rangeStart=rangeStart||selectedDate||od();rangeEnd=rangeEnd||selectedDate||od()}render(p)}});datepick.onchange=()=>{selectedDate=datepick.value;render(p)};const rs=document.getElementById("rangeStart"),re=document.getElementById("rangeEnd");if(rs&&re){rs.onchange=()=>{if(re.value&&rs.value>re.value){rs.setCustomValidity("Data inicial maior que a final");rs.reportValidity();return}rs.setCustomValidity("");rangeStart=rs.value;rangeEnd=re.value;render(p)};re.onchange=()=>{if(rs.value&&re.value<rs.value){re.setCustomValidity("Data final menor que a inicial");re.reportValidity();return}re.setCustomValidity("");rangeStart=rs.value;rangeEnd=re.value;render(p)}};const imp=document.getElementById("importEfetivos");if(imp){imp.style.display=(p.perfil==="administrador"||String(p.email||"").toLowerCase()==="gerencia.recreio@cocobambu.com")?"":"none";imp.onclick=importarEfetivos;}exportCsv.onclick=exportar;q.oninput=draw;type.onchange=draw;st.onchange=draw;clear.onclick=()=>{q.value="";type.value="";st.value="";draw()};draw();window.resumoEstaffCaixa?.({base:today,periodo,rangeStart,rangeEnd,dayCount:day.length,dayValue:sum(day),monthCount:mon.length,monthValue:sum(mon)})}function inPeriod(value){const base=selectedDate||od(),d=String(value||"").slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;if(periodo==="mes")return d.slice(0,7)===base.slice(0,7);if(periodo==="semana"){const ref=new Date(base+"T12:00:00"),ini=new Date(ref);ini.setDate(ref.getDate()-((ref.getDay()+6)%7));const fim=new Date(ini);fim.setDate(ini.getDate()+6);return d>=ini.toISOString().slice(0,10)&&d<=fim.toISOString().slice(0,10)}if(periodo==="personalizado")return d>=(rangeStart||base)&&d<=(rangeEnd||base);return d===base}function filtered(){const qv=q.value.toLowerCase(),tv=type.value,sv=st.value;return rows.filter(x=>{const tabOk=tab==="todos"||tab==="rel"||tab==="conf"&&x.status==="aguardando_conferencia"||x.categoria===tab;return inPeriod(x.data_operacional)&&tabOk&&(!tv||x.categoria===tv)&&(!sv||x.status===sv)&&(!qv||String(x.colaborador_nome_extraido||"").toLowerCase().includes(qv))})}async function exportar(){
  const botao=document.getElementById("exportCsv");
  if(botao){botao.disabled=true;botao.textContent="Preparando Excel...";}
  try{
    if(typeof XLSX==="undefined")throw new Error("Biblioteca Excel não carregada.");
    await carregarEfetivos();
    if(!efetivos.size)throw new Error("O cadastro de efetivos não foi carregado. Verifique o acesso ao Supabase e tente novamente.");
    // Paginação independente dos 500 registros exibidos na tela.
    const registros=[];
    const campos="id,categoria,origem,data_hora_recebimento,data_operacional,data_documento,colaborador_nome_extraido,valor_extraido,dados_extraidos,status";
    for(let inicio=0;;inicio+=1000){
      const {data,error}=await sb.from("caixa_lancamentos").select(campos).neq("status","cancelado").order("data_hora_recebimento",{ascending:false}).range(inicio,inicio+999);
      if(error)throw error;
      registros.push(...(data||[]));
      if(!data||data.length<1000)break;
    }
    const busca=(document.getElementById("q")?.value||"").toLocaleLowerCase("pt-BR");
    const tipo=document.getElementById("type")?.value||"";
    const status=document.getElementById("st")?.value||"";
    const abaExportacao=tab==="estaff"?"todos":tab;
    const filtrados=registros.filter(x=>{
      const abaOk=abaExportacao==="todos"||abaExportacao==="rel"||(abaExportacao==="conf"&&x.status==="aguardando_conferencia")||x.categoria===abaExportacao;
      return inPeriod(x.data_operacional)&&abaOk&&(!tipo||x.categoria===tipo)&&(!status||x.status===status)&&(!busca||String(x.colaborador_nome_extraido||"").toLocaleLowerCase("pt-BR").includes(busca));
    });
    if(["todos","rel","conf"].includes(abaExportacao)&&(!tipo||tipo==="estaff")){
      const ref=selectedDate||od(),d=new Date(ref+"T12:00:00"),iso=x=>[x.getFullYear(),String(x.getMonth()+1).padStart(2,"0"),String(x.getDate()).padStart(2,"0")].join("-");
      let a=ref,b=ref;
      if(periodo==="mes"){a=ref.slice(0,7)+"-01";b=iso(new Date(d.getFullYear(),d.getMonth()+1,0))}
      if(periodo==="semana"){d.setDate(d.getDate()-(d.getDay()+6)%7);a=iso(d);d.setDate(d.getDate()+6);b=iso(d)}
      if(periodo==="personalizado"){a=rangeStart||ref;b=rangeEnd||ref}
      const {data}=await sb.auth.getSession();if(!data.session)throw Error("Sessão inválida");
      const resp=await fetch("https://eujcktievzdhfjpfpuql.supabase.co/functions/v1/caixa-consultar-estaff?"+new URLSearchParams({inicio:a,fim:b}),{headers:{Authorization:"Bearer "+data.session.access_token},cache:"no-store"});
      const j=await resp.json();if(!resp.ok)throw Error(j.error||"Falha na consulta ESTAFF");
      const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
      for(const x of j.servicos){const st=x.caixa_estaff_fechamentos?.status||x.status;if(st==="cancelado"||(status&&st!==status)||(abaExportacao==="conf"&&st!=="aguardando_conferencia")||(busca&&!norm(x.colaborador).includes(norm(busca))))continue;
      filtrados.push({id:"estaff:"+x.id,categoria:"estaff",data_operacional:x.data_servico,data_documento:x.data_servico,colaborador_nome_extraido:x.colaborador,valor_extraido:Number(x.bruto||0),status:st,estaff:x});}
    }
    if(!filtrados.length){alert("Nenhum lançamento encontrado para os filtros selecionados.");return;}
    const numerosExportados=await carregarNumerosRecibos(filtrados.filter(x=>!x.estaff));
    const wb=XLSX.utils.book_new();
    const tituloPeriodo=periodo==="personalizado"?(rangeStart||"")+" a "+(rangeEnd||""):periodo==="mes"?"Mês":periodo==="semana"?"Semana":"Dia";
    const base=selectedDate||od();
    const refDate=new Date(base+"T12:00:00"),isoDate=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");let ini=base,fim=base;if(periodo==="mes"){ini=base.slice(0,7)+"-01";fim=isoDate(new Date(refDate.getFullYear(),refDate.getMonth()+1,0))}else if(periodo==="semana"){refDate.setDate(refDate.getDate()-(refDate.getDay()+6)%7);ini=isoDate(refDate);refDate.setDate(refDate.getDate()+6);fim=isoDate(refDate)}else if(periodo==="personalizado"){ini=rangeStart||base;fim=rangeEnd||base}const brDate=v=>v.split("-").reverse().join("/");
    const resumo=[["GESTÃO COCO BAMBU | RELATÓRIO DO CAIXA"],["Período",brDate(ini)+" a "+brDate(fim)],["Data de referência",base.split("-").reverse().join("/")],["Unidade","Coco Bambu Recreio"],["Tipo",tipo||"Todos"],["Status",status||"Todos"],["Colaborador",busca||"Todos"],["Gerado em",new Date().toLocaleString("pt-BR")],[],["CATEGORIA","QUANTIDADE","TOTAL (R$)","% DO TOTAL"]];
    for(const c of ["freelance","dobra","folga","vale","estaff"]){const itens=filtrados.filter(x=>x.categoria===c);resumo.push([c==="estaff"?"ESTAFF":cat[c],itens.length,itens.reduce((n,x)=>n+Number(x.valor_extraido||0),0)]);}
    resumo.push(["TOTAL GERAL",filtrados.length,filtrados.reduce((n,x)=>n+Number(x.valor_extraido||0),0)]);
    const totalResumo=resumo[resumo.length-1][2];for(const linha of resumo.slice(10))linha[3]=totalResumo?linha[2]/totalResumo:0;
    const wsResumo=XLSX.utils.aoa_to_sheet(resumo);wsResumo["!cols"]=[{wch:35},{wch:27},{wch:20}];
    for(let i=11;i<=resumo.length;i++){const cel=wsResumo["C"+i];if(cel)cel.z='"R$" #,##0.00';}
    XLSX.utils.book_append_sheet(wb,wsResumo,"RESUMO");
    const colunas=["Data operacional","Data documento","Categoria","Recibo","Colaborador","Função","Motivo","Valor (R$)"];
    const dataBR=v=>{
      const str=String(v||"").slice(0,10);
      return /^\d{4}-\d{2}-\d{2}$/.test(str)?str.slice(8,10)+"/"+str.slice(5,7)+"/"+str.slice(0,4):str;
    };
    const montar=(itens,nome)=>{
      const linhas=[["GESTÃO COCO BAMBU | "+nome],["Período",tituloPeriodo],["Registros",itens.length],[],colunas];
      for(const x of itens)linhas.push([dataBR(x.data_operacional),dataBR(x.data_documento),x.estaff?"ESTAFF":cat[x.categoria]||x.categoria,x.estaff?String(x.estaff.servico_id||""):numerosExportados.get(x.id)||"",x.colaborador_nome_extraido||"",x.estaff?x.estaff.funcao||"":funcaoDe(x),["freelance","dobra","folga"].includes(x.categoria)?"Reforçar Setor":"",Number(x.valor_extraido||0)]);
      linhas.push(["TOTAL","","","","","","",itens.reduce((n,x)=>n+Number(x.valor_extraido||0),0)]);
      const ws=XLSX.utils.aoa_to_sheet(linhas);
      const largurasMin=[16,16,11,17,18,12,15,12];
      const largurasMax=[19,19,14,19,38,29,20,17];
      ws["!cols"]=colunas.map((cab,j)=>{
        const conteudos=[cab,...linhas.slice(5,-1).map(l=>String(l[j]??""))];
        return {wch:Math.max(largurasMin[j],Math.min(largurasMax[j],Math.max(...conteudos.map(v=>v.length))+2))};
      });
      ws["!autofilter"]={ref:"A5:H"+(5+itens.length)};
      for(let i=6;i<=6+itens.length;i++){const cel=ws["H"+i];if(cel)cel.z='"R$" #,##0.00';}
      XLSX.utils.book_append_sheet(wb,ws,nome);
    };
    montar(filtrados,"LANÇAMENTOS");
    for(const [c,nome] of [["freelance","FREELANCES"],["dobra","DOBRAS"],["folga","FOLGAS"],["vale","VALES"],["estaff","ESTAFF"]]){
      const itens=filtrados.filter(x=>x.categoria===c);
      if(itens.length)montar(itens,nome);
    }
    // ExcelJS aplica estilos reais no arquivo XLSX; SheetJS permanece para importação.
    if(typeof ExcelJS==="undefined")throw new Error("Biblioteca de formatação Excel não carregada. Atualize a página e tente novamente.");
    const excel=new ExcelJS.Workbook();
    const borda={top:{style:"thin",color:{argb:"FFFF6500"}},left:{style:"thin",color:{argb:"FFFF6500"}},bottom:{style:"thin",color:{argb:"FFFF6500"}},right:{style:"thin",color:{argb:"FFFF6500"}}};
    const corMarrom="FF994600",corLaranja="FFFF6500";
    for(const aba of wb.SheetNames){
      const origem=wb.Sheets[aba];
      const dados=XLSX.utils.sheet_to_json(origem,{header:1,defval:"",raw:true});
      const plan=excel.addWorksheet(aba,{views:[{state:"frozen",ySplit:5}]});
      for(const linha of dados)plan.addRow(linha);
      const ehResumo=aba==="RESUMO";
      const ehEstaff=aba==="ESTAFF";
      const qtd=ehResumo?Math.max(3,...dados.map(l=>l.length)):8;
      plan.columns=Array.from({length:qtd},(_,j)=>({width:ehResumo?[38,26,22][j]||18:origem["!cols"]?.[j]?.wch||17}));
      plan.getRow(1).height=23;
      for(const cel of [plan.getRow(1).getCell(1),plan.getRow(1).getCell(2)]){
        cel.fill={type:"pattern",pattern:"solid",fgColor:{argb:corMarrom}};
        cel.font={name:"Calibri",size:12,bold:true,color:{argb:"FFFFFFFF"}};
      }
      const faixa=(row,j1,j2,escura=false,alternada=false)=>{for(let j=j1;j<=j2;j++){const c=row.getCell(j);c.border=borda;c.fill={type:"pattern",pattern:"solid",fgColor:{argb:escura?corMarrom:alternada?"FFFFF1E3":"FFFFFFFF"}};c.font={name:"Calibri",size:11,bold:escura,color:{argb:escura?"FFFFFFFF":"FF111111"}};c.alignment={vertical:"middle",wrapText:true,horizontal:j===1?"left":"right"};}row.height=23;};
      plan.mergeCells(1,1,1,qtd);faixa(plan.getRow(1),1,qtd,true);plan.getCell("A1").alignment={vertical:"middle",horizontal:"left"};
      if(ehResumo){
        plan.columns=[{width:38},{width:26},{width:22},{width:18}];
        plan.views=[{state:"frozen",ySplit:1}];
        for(let n=2;n<=8;n++){plan.mergeCells(n,2,n,4);faixa(plan.getRow(n),1,4,false,n%2===0);plan.getCell(n,2).alignment={vertical:"middle",horizontal:"left"};}
        for(let n=10;n<=plan.rowCount;n++){faixa(plan.getRow(n),1,4,n===10||n===plan.rowCount,n%2===0);if(n>10){plan.getCell(n,3).numFmt='"R$" #,##0.00';plan.getCell(n,4).numFmt="0.0%";}}
        const fimResumo=plan.rowCount;
        plan.addRow([]);const titulo=plan.addRow(["PARTICIPAÇÃO NOS GASTOS"]);plan.mergeCells(titulo.number,1,titulo.number,4);faixa(titulo,1,4,true);
        for(let n=11;n<fimResumo;n++){const origem=plan.getRow(n),p=Number(origem.getCell(4).value||0);const linha=plan.addRow([origem.getCell(1).value,"█".repeat(Math.round(p*20)),origem.getCell(3).value,p]);faixa(linha,1,4,false,n%2===0);linha.getCell(2).font={name:"Calibri",size:10,color:{argb:corMarrom}};linha.getCell(2).alignment={horizontal:"left"};linha.getCell(3).numFmt='"R$" #,##0.00';linha.getCell(4).numFmt="0.0%";}
      }else{
        const cab=plan.getRow(5);cab.height=25;
        for(let j=1;j<=8;j++){
          const c=cab.getCell(j);c.fill={type:"pattern",pattern:"solid",fgColor:{argb:corMarrom}};
          c.font={name:"Calibri",size:11,bold:true,color:{argb:"FFFFFFFF"}};
          c.alignment={vertical:"middle",horizontal:"left"};c.border=borda;
        }
        for(let n=6;n<=plan.rowCount;n++){
          const row=plan.getRow(n);row.height=20;
          for(let j=1;j<=8;j++){
            const c=row.getCell(j);c.border=borda;
            c.font={name:"Calibri",size:11,color:{argb:"FF111111"},bold:n===plan.rowCount};
            c.alignment={vertical:"middle",horizontal:j===8?"right":"left"};
          }
          const valor=row.getCell(8);
          if(typeof valor.value==="number")valor.numFmt='"R$" #,##0.00';
        }
        plan.autoFilter={from:{row:5,column:1},to:{row:5,column:8}};
        if(ehEstaff){
          const itens=filtrados.filter(x=>x.estaff),grupos=new Map();
          for(const x of itens){const f=x.estaff.caixa_estaff_fechamentos||{},k=f.periodo_inicio+"|"+f.periodo_fim;if(!grupos.has(k))grupos.set(k,[]);grupos.get(k).push(x.estaff);}
          const soma=(a,k)=>a.reduce((n,x)=>n+Number(x[k]||0),0);
          const linhas=[["RESUMO DE GASTOS POR SEMANA"],["Valores das diárias realizadas no período filtrado"],["Início","Fim","Diárias","Profissionais","Valor das diárias","Taxas","Total bruto","Status"]];
          for(const [k,g] of [...grupos].sort((a,b)=>a[0].localeCompare(b[0]))){const [ini,fim]=k.split("|");linhas.push([dataBR(ini),dataBR(fim),g.length,new Set(g.map(x=>String(x.colaborador||"").toLowerCase())).size,soma(g,"diaria"),soma(g,"taxa"),soma(g,"bruto"),g.every(x=>x.caixa_estaff_fechamentos?.status==="pago")?"Pago":g.some(x=>x.caixa_estaff_fechamentos?.status==="pago")?"Parcial":"Pendente"]);}
          const all=itens.map(x=>x.estaff);linhas.push([periodo==="mes"?"TOTAL MENSAL":"TOTAL DO PERÍODO","",all.length,new Set(all.map(x=>String(x.colaborador||"").toLowerCase())).size,soma(all,"diaria"),soma(all,"taxa"),soma(all,"bruto"),""]);linhas.push([]);
          plan.spliceRows(4,0,...linhas);
          const total=4+linhas.length-2,cab=5+linhas.length;
          plan.mergeCells(4,1,4,8);plan.mergeCells(5,1,5,8);faixa(plan.getRow(4),1,8,true);faixa(plan.getRow(5),1,8);
          for(let n=6;n<=total;n++){faixa(plan.getRow(n),1,8,n===6||n===total,n%2===0);if(n>6)for(let j=5;j<=7;j++)plan.getCell(n,j).numFmt='"R$" #,##0.00';}
          plan.getColumn(1).width=23;plan.getColumn(5).width=Math.max(24,plan.getColumn(5).width);plan.getColumn(7).width=19;
          plan.autoFilter={from:{row:cab,column:1},to:{row:cab+itens.length,column:8}};plan.views=[{state:"frozen",ySplit:1}];
          for(let n=7;n<total;n++){const c=plan.getCell(n,8),p=c.value==="Pago";c.fill={type:"pattern",pattern:"solid",fgColor:{argb:p?"FFE2F0D9":"FFFFEBC9"}};c.font={bold:true,color:{argb:p?"FF176B35":"FF805500"}};}
          for(let n=cab+1;n<=cab+itens.length;n++){for(const j of [1,2,4])plan.getCell(n,j).alignment={vertical:"middle",horizontal:"center"};const c=plan.getCell(n,4),v=String(c.value??"");if(/^[1-9][0-9]{0,14}$/.test(v)){c.value=Number(v);c.numFmt="0";}}
          faixa(plan.getRow(cab+itens.length+1),1,8,true);plan.getCell(cab+itens.length+1,8).numFmt='"R$" #,##0.00';
          plan.addRow([]);let t=plan.addRow(["CONTROLE DE PAGAMENTOS"]);plan.mergeCells(t.number,1,t.number,8);faixa(t,1,8,true);
          for(const [nome,g] of [["Pago",all.filter(x=>x.caixa_estaff_fechamentos?.status==="pago")],["Pendente",all.filter(x=>x.caixa_estaff_fechamentos?.status!=="pago")],["TOTAL",all]]){const row=plan.addRow([nome,"",g.length,"",soma(g,"diaria"),soma(g,"taxa"),soma(g,"bruto"),""]);faixa(row,1,8,nome==="TOTAL");for(let j=5;j<=7;j++)row.getCell(j).numFmt='"R$" #,##0.00';}
          plan.addRow([]);t=plan.addRow(["GASTOS POR FUNÇÃO"]);plan.mergeCells(t.number,1,t.number,8);faixa(t,1,8,true);faixa(plan.addRow(["Função","","Diárias","Profissionais","Valor das diárias","Taxas","Total bruto",""]),1,8,true);
          const fun=new Map();for(const x of all){const k=String(x.funcao||"Não informada").trim().toLocaleLowerCase("pt-BR");if(!fun.has(k))fun.set(k,[]);fun.get(k).push(x);}
          for(const [k,g] of [...fun].sort((a,b)=>soma(b[1],"bruto")-soma(a[1],"bruto"))){const row=plan.addRow([g[0].funcao||"Não informada","",g.length,new Set(g.map(x=>String(x.colaborador||"").toLowerCase())).size,soma(g,"diaria"),soma(g,"taxa"),soma(g,"bruto"),""]);plan.mergeCells(row.number,1,row.number,2);faixa(row,1,8,false,row.number%2===0);for(let j=5;j<=7;j++)row.getCell(j).numFmt='"R$" #,##0.00';}
          const ft=plan.addRow(["TOTAL","",all.length,"",soma(all,"diaria"),soma(all,"taxa"),soma(all,"bruto"),""]);faixa(ft,1,8,true);for(let j=5;j<=7;j++)ft.getCell(j).numFmt='"R$" #,##0.00';
        }
      }
      if(ehResumo||ehEstaff){plan.pageSetup={paperSize:9,orientation:ehEstaff?"landscape":"portrait",fitToPage:true,fitToWidth:1,fitToHeight:0};}
    }
    const buffer=await excel.xlsx.writeBuffer();
    const url=URL.createObjectURL(new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
    const link=document.createElement("a");link.href=url;link.download="Caixa-Coco-Bambu-"+base+"-"+periodo+".xlsx";document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(e){console.error("Exportação Excel:",e);alert("Não foi possível exportar: "+e.message);}
  finally{if(botao){botao.disabled=false;botao.textContent="⇩  Exportar Excel";}}
}
function fmtD(v){return v?String(v).slice(0,10).split("-").reverse().join("/"):"—"}function statusColeta(c){const vs=vales.filter(v=>v.coleta_id===c.id),d=vs.filter(v=>v.status_rh==="descontado").length,n=vs.filter(v=>v.status_rh==="nao_descontar").length;if(c.status==="cancelada")return"Cancelada";if(vs.length&&d+n===vs.length)return"Concluída";if(d||n)return"Parcialmente descontada";return"Aguardando RH"}function exportColeta(c){const vs=vales.filter(v=>v.coleta_id===c.id),dados=vs.map((v,i)=>({"Nº":i+1,"Colaborador":v.nome_extraido||"","Tipo":v.tipo_vale==="adiantamento"?"Adiantamento Salarial":"Consumo","Data do Vale":fmtD(v.data_vale),"Valor":Number(v.valor||0),"Status RH":v.status_rh==="descontado"?"Descontado":v.status_rh==="nao_descontar"?"Não descontar":"Pendente","Descontado em":v.descontado_em?new Date(v.descontado_em).toLocaleString("pt-BR"):"","Motivo":v.motivo_nao_descontar||""})),tot=vs.reduce((a,v)=>a+Number(v.valor||0),0),ws=XLSX.utils.aoa_to_sheet([["COCO BAMBU RECREIO — CONTROLE DE VALES"],["COLETA "+c.numero],["Data da coleta",fmtD(c.data_coleta)],["Mês da coleta",new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric"}).format(new Date(c.mes_coleta+"T12:00:00"))],["Quantidade de vales",vs.length],["Valor total",tot],[]]);XLSX.utils.sheet_add_json(ws,dados,{origin:"A8"});ws["!cols"]=[{wch:6},{wch:34},{wch:24},{wch:16},{wch:14},{wch:22},{wch:24},{wch:30}];const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"COLETA "+c.numero);XLSX.writeFile(wb,"Coleta-"+c.numero+".xlsx")}function exportTodas(){const wb=XLSX.utils.book_new(),res=coletas.map(c=>{const vs=vales.filter(v=>v.coleta_id===c.id);return{"Coleta":c.numero,"Mês":new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric"}).format(new Date(c.mes_coleta+"T12:00:00")),"Data":fmtD(c.data_coleta),"Qtd. Vales":vs.length,"Consumo":vs.filter(v=>v.tipo_vale!=="adiantamento").reduce((a,v)=>a+Number(v.valor||0),0),"Adiantamentos":vs.filter(v=>v.tipo_vale==="adiantamento").reduce((a,v)=>a+Number(v.valor||0),0),"Valor Total":vs.reduce((a,v)=>a+Number(v.valor||0),0),"Descontados":vs.filter(v=>v.status_rh==="descontado").length,"Pendentes":vs.filter(v=>v.status_rh==="pendente").length,"Não descontar":vs.filter(v=>v.status_rh==="nao_descontar").length,"Status":statusColeta(c)}});let ws=XLSX.utils.json_to_sheet(res);ws["!cols"]=[{wch:10},{wch:20},{wch:14},{wch:12},{wch:16},{wch:18},{wch:16},{wch:14},{wch:12},{wch:15},{wch:24}];XLSX.utils.book_append_sheet(wb,ws,"RESUMO GERAL");coletas.forEach(c=>{const vs=vales.filter(v=>v.coleta_id===c.id),d=vs.map((v,i)=>({"Nº":i+1,"Colaborador":v.nome_extraido||"","Tipo":v.tipo_vale==="adiantamento"?"Adiantamento Salarial":"Consumo","Data do Vale":fmtD(v.data_vale),"Valor":Number(v.valor||0),"Status RH":v.status_rh,"Descontado em":v.descontado_em?new Date(v.descontado_em).toLocaleString("pt-BR"):"","Motivo":v.motivo_nao_descontar||""}));let sh=XLSX.utils.json_to_sheet(d);sh["!cols"]=[{wch:6},{wch:34},{wch:24},{wch:16},{wch:14},{wch:22},{wch:24},{wch:30}];XLSX.utils.book_append_sheet(wb,sh,("COLETA "+c.numero).slice(0,31))});XLSX.writeFile(wb,"Coletas-de-Vales.xlsx")}async function baixaVale(id,status){const v=vales.find(x=>x.id===id);if(!v)return;let motivo=null;if(status==="nao_descontar"){motivo=prompt("Informe o motivo para não descontar:");if(!motivo)return}const p=await CBAuth.currentProfile(),uid=p?.id||null,old=v.status_rh,upd={status_rh:status,baixa_atualizada_em:new Date().toISOString(),descontado_em:status==="descontado"?new Date().toISOString():null,descontado_por:status==="descontado"?uid:null,motivo_nao_descontar:motivo};let {error}=await sb.from("caixa_vales").update(upd).eq("id",id);if(error){alert(error.message);return}await sb.from("caixa_vales_auditoria").insert({vale_id:id,coleta_id:v.coleta_id,acao:"alteracao_status_rh",status_anterior:old,status_novo:status,motivo,usuario_id:uid});Object.assign(v,upd);drawColetas()}function drawColetas(){const area=document.getElementById("tb");if(!area)return;const c=coletaSel||coletas[0],all=vales.filter(v=>v.coleta_id),total=all.reduce((a,v)=>a+Number(v.valor||0),0),ad=all.filter(v=>v.status_rh==="descontado"),ap=all.filter(v=>v.status_rh==="pendente"),an=all.filter(v=>v.status_rh==="nao_descontar");if(!c){area.innerHTML='<div class="collect-page"><div class="collect-sub"><b>Coletas de Vales</b><span>Todos os Vales</span></div><div class="collect-empty"><h3>Nenhuma coleta registrada</h3><p>A primeira coleta será criada automaticamente pelo primeiro vale enviado no Telegram.</p><small>Corte operacional às 01:00 · dias sem vales não geram coleta.</small></div></div>';return}coletaSel=c;const vs=vales.filter(v=>v.coleta_id===c.id),tot=vs.reduce((a,v)=>a+Number(v.valor||0),0),desc=vs.filter(v=>v.status_rh==="descontado"),pend=vs.filter(v=>v.status_rh==="pendente"),nd=vs.filter(v=>v.status_rh==="nao_descontar"),st=statusColeta(c),month=new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric"}).format(new Date(c.mes_coleta+"T12:00:00"));area.innerHTML='<div class="collect-page"><div class="collect-sub"><b>Coletas de Vales</b><span>Todos os Vales</span><em>'+month+'</em></div><div class="collect-overview"><div><small>Total de Coletas</small><b>'+coletas.length+'</b></div><div><small>Vales Recolhidos</small><b>'+all.length+'</b></div><div><small>Valor Total</small><b>'+BRL.format(total)+'</b></div><div><small>Aguardando Desconto</small><b>'+ap.length+'</b><i>'+BRL.format(ap.reduce((a,v)=>a+Number(v.valor||0),0))+'</i></div><div><small>Já Descontados</small><b>'+ad.length+'</b><i>'+BRL.format(ad.reduce((a,v)=>a+Number(v.valor||0),0))+'</i></div><div><small>Não Descontar</small><b>'+an.length+'</b><i>'+BRL.format(an.reduce((a,v)=>a+Number(v.valor||0),0))+'</i></div></div><div class="collect-layout"><div class="collect-list"><div class="collect-head"><h3>Lista de Coletas</h3><button id="allXlsx">⇩ Excel</button></div>'+coletas.map(x=>{const xv=vales.filter(v=>v.coleta_id===x.id),xd=xv.filter(v=>v.status_rh==="descontado").length;return '<button class="collect-item '+(x.id===c.id?"sel":"")+'" data-c="'+x.id+'"><b>COLETA '+x.numero+'</b><i>'+statusColeta(x)+'</i><span>'+new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric"}).format(new Date(x.mes_coleta+"T12:00:00")).toUpperCase()+'</span><em>'+fmtD(x.data_coleta)+' · '+xv.length+' vales · '+xd+' / '+xv.length+' descontados</em><strong>'+BRL.format(xv.reduce((a,v)=>a+Number(v.valor||0),0))+'</strong></button>'}).join("")+'</div><div class="collect-detail"><div class="collect-title"><div><small>Detalhes da Coleta</small><h2>COLETA '+c.numero+' <span class="collect-status">'+st+'</span></h2></div><button id="oneXlsx">⇩ Exportar</button></div><div class="collect-kpis"><div><small>Data da Coleta</small><b>'+fmtD(c.data_coleta)+'</b></div><div><small>Mês da Coleta</small><b>'+month+'</b></div><div><small>Total de Vales</small><b>'+vs.length+'</b></div><div><small>Valor Total</small><b>'+BRL.format(tot)+'</b></div></div><div class="rh-kpis"><span><b>'+desc.length+'</b> Descontados<br>'+BRL.format(desc.reduce((a,v)=>a+Number(v.valor||0),0))+'</span><span><b>'+pend.length+'</b> Pendentes<br>'+BRL.format(pend.reduce((a,v)=>a+Number(v.valor||0),0))+'</span><span><b>'+nd.length+'</b> Não descontar<br>'+BRL.format(nd.reduce((a,v)=>a+Number(v.valor||0),0))+'</span></div><div class="collect-table-title"><h3>Vales da Coleta</h3><input id="valeBusca" placeholder="Buscar por colaborador..."></div><div class="collect-table"><table><thead><tr><th>#</th><th>Colaborador</th><th>Tipo</th><th>Data do Vale</th><th>Valor</th><th>Status RH</th><th>Descontado em</th><th>Ações</th></tr></thead><tbody>'+vs.map((v,i)=>'<tr><td>'+(i+1)+'</td><td>'+(v.nome_extraido||"—")+'</td><td><span class="vale-type '+v.tipo_vale+'">'+(v.tipo_vale==="adiantamento"?"Adiantamento":"Consumo")+'</span></td><td>'+fmtD(v.data_vale)+'</td><td>'+BRL.format(Number(v.valor||0))+'</td><td><span class="rh '+v.status_rh+'">'+v.status_rh.replaceAll("_"," ")+'</span></td><td>'+(v.descontado_em?new Date(v.descontado_em).toLocaleString("pt-BR"):"—")+'</td><td><button data-baixa="'+v.id+'" data-s="descontado">✓</button> <button data-baixa="'+v.id+'" data-s="nao_descontar">×</button></td></tr>').join("")+'</tbody></table></div><div class="collect-actions">'+(pend.length?'<button id="allPaid" class="green-btn">✓ Marcar todos como descontados</button>':'')+'<button id="printCollect">▣ Imprimir Coleta</button></div></div></div></div>';document.querySelectorAll("[data-c]").forEach(x=>x.onclick=()=>{coletaSel=coletas.find(y=>y.id===x.dataset.c);drawColetas()});document.querySelectorAll("[data-baixa]").forEach(x=>x.onclick=()=>baixaVale(x.dataset.baixa,x.dataset.s));oneXlsx.onclick=()=>exportColeta(c);allXlsx.onclick=exportTodas;const apb=document.getElementById("allPaid");if(apb)apb.onclick=()=>baixarTodos();printCollect.onclick=()=>window.print();const q=document.getElementById("valeBusca");q.oninput=()=>{const z=q.value.toLowerCase();document.querySelectorAll(".collect-table tbody tr").forEach(tr=>tr.hidden=!tr.children[1].textContent.toLowerCase().includes(z))}}
function draw(){if(tab==="estaff"){window.renderEstaffCaixa(document.getElementById("tb"),{base:selectedDate||od(),periodo,rangeStart,rangeEnd,busca:q.value,status:st.value});return}let a=filtered();if(tab==="vale"){drawColetas();return}if(tab==="rel"){const f=c=>a.filter(x=>x.categoria===c),total=sum(a);tb.innerHTML='<div class="report-summary"><h3>Relatório do período</h3><div class="cards">'+card("Freelances",f("freelance"),"♧","blue")+card("Dobras",f("dobra"),"↻","green")+card("Compra de Folgas",f("folga"),"▣","orange")+card("Vales",f("vale"),"▭","purple")+'<div class="card total"><div><small>Total do período</small><em>'+a.length+' lançamentos</em><strong>'+BRL.format(total)+'</strong></div></div></div></div>';return}tb.innerHTML=a.length?'<table><thead><tr><th>Horário</th><th>Tipo</th><th>Colaborador</th><th>Função</th><th>Recibo</th><th>Data do documento</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead><tbody>'+a.map(x=>'<tr data-id="'+x.id+'"><td>'+new Date(x.data_hora_recebimento).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+'</td><td><span class="tag">'+cat[x.categoria]+'</span></td><td class="cx-name" title="Clique para ver detalhes">'+(x.colaborador_nome_extraido||"—")+'</td><td>'+(funcaoDe(x)||"Não cadastrado")+'</td><td>'+reciboDe(x)+'</td><td>'+String(x.data_documento||x.data_operacional).split("-").reverse().join("/")+'</td><td><b>'+BRL.format(Number(x.valor_extraido||0))+'</b></td><td><span class="tag ok">'+x.status.replaceAll("_"," ")+'</span></td><td class="actions">◉ &nbsp; ✎</td></tr>').join("")+'</tbody></table>':'<div class="empty">Nenhum lançamento neste filtro.</div>';document.querySelectorAll("tbody tr .cx-name").forEach(td=>td.onclick=()=>detail(rows.find(x=>x.id===td.closest("tr").dataset.id)))}async function detail(x){if(!x)return;detailEl=document.getElementById("detail");if(!detailEl)return;detailEl.hidden=false;detailEl.closest(".workspace")?.classList.add("show-detail");let proof='<div class="proof">Comprovante não disponível</div>',cp=x.caixa_comprovantes?.[0];if(cp?.storage_path){const {data:signed}=await sb.storage.from(cp.bucket||'caixa-comprovantes').createSignedUrl(cp.storage_path,600);if(signed?.signedUrl)proof='<div class="proof"><img class="proof-img" src="'+signed.signedUrl+'" alt="Comprovante" title="Clique para ampliar"><a href="'+signed.signedUrl+'" target="_blank">⛶</a></div><div id="proofZoom" class="proof-zoom" hidden><button type="button" class="proof-close">×</button><img src="'+signed.signedUrl+'" alt="Comprovante ampliado"></div>';}detailEl.innerHTML='<h3>Detalhes do Lançamento <button type="button" class="cx-detail-close" aria-label="Fechar detalhes">×</button></h3><div style="margin-bottom:12px"><span class="tag">'+cat[x.categoria]+'</span></div>'+[['Colaborador',x.colaborador_nome_extraido||"—"],['Função',funcaoDe(x)||"Não cadastrado"],['Número do recibo',reciboDe(x)],['Data do documento',String(x.data_documento||x.data_operacional).split("-").reverse().join("/")],['Valor',BRL.format(Number(x.valor_extraido||0))],['Status',x.status.replaceAll("_"," ")],['Registrado em',new Date(x.data_hora_recebimento).toLocaleString("pt-BR")],['Origem',x.origem==="telegram"?"🔵 Telegram":x.origem||"—"]].map(y=>'<div class="drow"><span class="muted">'+y[0]+'</span><b>'+y[1]+'</b></div>').join("") +proof;detailEl.querySelector('.cx-detail-close').onclick=()=>{detailEl.hidden=true;detailEl.closest('.workspace')?.classList.remove('show-detail')};const zi=detailEl.querySelector('.proof-img'),zm=detailEl.querySelector('#proofZoom');if(zi&&zm){zi.onclick=()=>{zm.hidden=false};zm.onclick=e=>{if(e.target===zm||e.target.classList.contains('proof-close'))zm.hidden=true}}}async function init(){let p=await CBAuth.currentProfile();if(!p||!p.ativo){location.href="../../index.html";return}let {data,error}=await sb.from("caixa_lancamentos").select("id,categoria,origem,data_hora_recebimento,data_operacional,data_documento,colaborador_nome_extraido,valor_extraido,dados_extraidos,status,caixa_comprovantes(bucket,storage_path,mime_type)").neq("status","cancelado").order("data_hora_recebimento",{ascending:false}).limit(500);if(error){R.innerHTML='<div class="empty">Erro ao carregar Caixa: '+error.message+'</div>';return}rows=data||[];window.caixaPerfil=p;await carregarEfetivos();numerosRecibos=await carregarNumerosRecibos(rows);const cr=await sb.from("caixa_coletas_vales").select("*").order("numero",{ascending:false});const vr=await sb.from("caixa_vales").select("id,lancamento_id,coleta_id,nome_extraido,tipo_vale,data_vale,valor,status_rh,descontado_em,descontado_por,motivo_nao_descontar");if(cr.error||vr.error){console.error("Coletas/Vales:",cr.error,vr.error)}coletas=cr.data||[];vales=vr.data||[];if(!coletas.length){const rr=await fetch("https://eujcktievzdhfjpfpuql.supabase.co/rest/v1/caixa_coletas_vales?select=*&order=numero.desc",{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+SUPABASE_PUBLISHABLE_KEY}});if(rr.ok)coletas=await rr.json()}if(!vales.length){const rr=await fetch("https://eujcktievzdhfjpfpuql.supabase.co/rest/v1/caixa_vales?select=id,lancamento_id,coleta_id,nome_extraido,tipo_vale,data_vale,valor,status_rh,descontado_em,descontado_por,motivo_nao_descontar",{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+SUPABASE_PUBLISHABLE_KEY}});if(rr.ok)vales=await rr.json()}render(p)}init();