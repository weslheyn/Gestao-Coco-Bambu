// Browser execution pending: Chromium executable not available in the current executor.
// Isolated Chromium regression. Real frontend, synthetic API. No outbound traffic.
const assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const dir=process.env.EP_TEST_ROOT||path.resolve(__dirname,'..');
const amount=1130.00;
const base={id:'00000000-0000-4000-8000-000000000001',kind:'funil',scope:'recreio',name:'Cliente fictício QA',email:'qa@example.invalid',phone:'000000000',event_date:'2027-01-04',event_time:'19:00',room:'Salão Jeri',shift:'Jantar',event_type:'Confraternização',package:'Pérola',guests:'10',amount,stage:'Lead',revision:1,financial:{version:2,adults:{qty:10,price:100,rate:13},children:{qty:0,price:0,rate:13},extra_adults:{qty:0,price:0,rate:13},extra_children:{qty:0,price:0,rate:13},extras:[]}};
const fixture=[base,{id:'00000000-0000-4000-8000-000000000002',kind:'calendario',scope:'recreio',name:'Calendário fictício QA',event_date:'2027-01-04',stage:'Fechado',room:'Salão Leblon',shift:'Almoço',amount:200,revision:1},{id:'00000000-0000-4000-8000-000000000003',kind:'cliente',scope:'recreio',name:'Cadastro fictício QA',revision:1}];
const catalog={template:{id:'QA',name:'Modelo fictício QA'},counts:{templates:1},source:'Dados fictícios QA',services:[{id:1,name:'Pérola (Seg a Sex)- 2027',price:100,active:true}],fields:[{variable:'salao',label:'Salão',field_type:'lov',options:['Salão Jeri ']},{variable:'tipo_cardapio',label:'Cardápio',field_type:'lov',options:['Pérola']},{variable:'tipo_servico',label:'Tipo de serviço',field_type:'lov',options:['Serviço à Inglesa']},{variable:'faturado_ou_antecipado',label:'Condição',field_type:'lov',options:['Antecipado','No ato']},{variable:'bebidas',label:'Bebidas',field_type:'lomv',options:['Água','Suco']}],payment_methods:[{name:'Meio fictício',active:true}],payment_conditions:['Antecipado','No ato']};
const json=(route,value,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS'},body:JSON.stringify(value)});
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 if(p==='/operacional/config.js'){res.setHeader('Content-Type','text/javascript');res.end("window.EP_CONFIG={url:'https://qa.invalid',key:'QA_ONLY'};");return;}
 const file=path.resolve(dir,'.'+p);
 if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html');
 if(p==='/homologacao.html')res.end(fs.readFileSync(file,'utf8').replace('https://pbbbgjauvgnnduvnoafn.supabase.co','https://qa.invalid'));
 else res.end(fs.readFileSync(file));
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 for(const viewport of [{width:1366,height:768},{width:390,height:844}]){
 const ctx=await browser.newContext({viewport}),page=await ctx.newPage(),errors=[],outside=[],requests=[];let rows=structuredClone(fixture);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{const u=new URL(route.request().url()),method=route.request().method();
 if(u.origin==='http://127.0.0.1:'+server.address().port)return route.continue();
 if(u.origin!=='https://qa.invalid'){outside.push(u.origin);return route.abort();}
 if(method==='OPTIONS')return json(route,{});
 requests.push([u.pathname,method]);
 const body=route.request().postDataJSON()||{};
 if(u.pathname==='/auth/v1/user')return json(route,{id:'qa-user'});
 if(u.pathname==='/rest/v1/rpc/ep_can_request_contract_link')return json(route,true);
 if(u.pathname==='/rest/v1/ep_records'){if(method==='PATCH'){const r=rows.find(x=>x.id===u.searchParams.get('id')?.replace('eq.',''));if(!r)return json(route,[]);Object.assign(r,body,{revision:r.revision+1});return json(route,[r]);}return json(route,rows);}
 if(u.pathname==='/rest/v1/ep_docsales_catalog')return json(route,[{captured_at:'2026-12-28T00:00:00Z',catalog}]);
 if(u.pathname==='/functions/v1/ep-docsales-catalog'){assert.equal(method,'POST');assert.deepEqual(body,{});return json(route,{state:'credential_missing'});}
 if(u.pathname.startsWith('/rest/v1/'))return json(route,[]);
 throw Error('Unexpected route '+u.pathname);
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/homologacao.html#access_token=qa-token&expires_in=3600');
 await page.locator('#app').waitFor({state:'visible'});await page.getByText('3 registros autorizados',{exact:false}).waitFor();
 const navigate=async name=>{await page.locator('#nav').getByRole('button',{name,exact:true}).click();await page.locator('#title').getByText(name,{exact:true}).waitFor();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'overflow '+name+' '+viewport.width);};
 for(const tab of ['Dashboard','Funil','Calendário','Vendas','Recuperação','Clientes','Pacotes','Agenda','Relatórios'])await navigate(tab);
 await navigate('Pacotes');await page.getByText('Correspondência dos espaços atuais',{exact:true}).waitFor();assert.equal(await page.locator('.packages article').count(),12);
 await page.getByRole('button',{name:'Testar conexão com DocSales'}).click();await page.getByText('Credencial do DocSales ainda não configurada no backend.',{exact:true}).waitFor();
 await navigate('Funil');assert.equal(await page.locator('.lane').count(),11);await page.getByRole('button',{name:'Detalhes / movimentar'}).click();
 const dialog=page.locator('#detail');await dialog.getByLabel('Condição oficial DocSales').waitFor();
 await dialog.getByLabel('Condição oficial DocSales').selectOption('Antecipado');await dialog.locator('[name=profile_payment_method]').fill('Meio fictício');
 await dialog.getByRole('button',{name:'Adicionar pagamento'}).click();const schedule=dialog.locator('section').filter({has:page.getByRole('heading',{name:'Cronograma financeiro',exact:true})}).last();
 await schedule.getByLabel('Tipo',{exact:true}).selectOption('sinal');await schedule.getByLabel('Vencimento').fill('2027-01-02');await schedule.getByLabel('Valor (R$)').fill('330,00');
 await schedule.getByRole('button',{name:'Adicionar pagamento'}).click();await schedule.getByLabel('Tipo',{exact:true}).last().selectOption('saldo');await schedule.getByLabel('Vencimento').last().fill('2027-01-04');await schedule.getByLabel('Valor (R$)').last().fill('800,00');
 await schedule.getByText(/Conciliado com o orçamento/).waitFor();
 await dialog.getByRole('button',{name:'Orçamento',exact:true}).click();await dialog.locator('[name=fin_adults_qty]').fill('11');await dialog.getByRole('button',{name:'+ Adicionar extra',exact:true}).click();await dialog.locator('[name=fin_extra_description]').fill('Suco fictício');await dialog.locator('[name=fin_extra_price]').fill('10');
 await dialog.getByRole('button',{name:'Contrato',exact:true}).click();await dialog.getByText('Cronograma de pagamentos',{exact:true}).waitFor();await dialog.getByText(/Falta programar/).waitFor();
 assert(await dialog.getByRole('button',{name:'Gerar / enviar contrato',exact:true}).isDisabled());
 await dialog.getByRole('button',{name:'Dados do evento',exact:true}).click();await schedule.getByLabel('Valor (R$)').last().fill('924,30');await schedule.getByText(/Conciliado com o orçamento/).waitFor();
 await dialog.locator('[name=stage]').selectOption('Proposta enviada');await dialog.getByRole('button',{name:'Salvar no banco'}).click();await page.getByText('Registro salvo.',{exact:true}).waitFor();
 assert.equal(rows[0].stage,'Proposta enviada');assert.equal(rows[0].amount,1254.30);assert.equal(rows[0].contract_profile.payment_schedule.length,2);assert.equal(rows[0].contract_profile.payment_schedule[1].amount_cents,92430);assert.equal(rows[0].contract_profile.docsales_fields.faturado_ou_antecipado,'Antecipado');
 await page.getByRole('button',{name:'Detalhes / movimentar'}).click();await dialog.getByRole('button',{name:'Contrato',exact:true}).click();await dialog.getByText('Pagamentos conciliados com o orçamento.',{exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Planejamento operacional',exact:true}).click();await dialog.getByRole('heading',{name:'Ordem de Serviço',exact:true}).waitFor();await dialog.getByText('Suco fictício',{exact:true}).waitFor();
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 console.log('PASS '+viewport.width+'px: nove áreas, 11 etapas, 12 pacotes, diagnóstico, orçamento/extras, condição, pagamentos, persistência simulada, contrato bloqueado, O.S.; zero chamadas externas.');
 await ctx.close();
 }
 }finally{if(browser)await browser.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
