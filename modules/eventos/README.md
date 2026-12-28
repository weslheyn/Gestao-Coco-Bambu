# Eventos — migração segura / prévia 1

**Não publicar nem mesclar antes de aprovação.** Esta branch adiciona somente `modules/eventos/`. Nenhum arquivo do Caixa, core ou banco de produção é modificado. A prévia não usa credenciais, SDKs, chamadas de rede, Webhooks, Firebase, Supabase, DocSales ou Sheets. Abra `index.html` localmente (por servidor HTTP estático); dados fictícios são inicializados no primeiro acesso, e os testes usam chaves de localStorage com prefixo `cb_eventos_preview_`. Não inserir dados reais. A opção Restaurar dados fictícios remove apenas as chaves explicitamente listadas desta prévia.

## Levantamento
Fonte: domínio https://gestaococobambu.com.br/eventos.html, inspecionado no navegador em 27/12/2026. Repositório confirmado por CNAME: weslheyn/escala-garcons, branch main. HTML v101 (blob 475f8a5fc9a6bcce7216ef4371e05beea99f68b4), JS (934d3d8f15a81784eaade79849ed8d799023ed90), CSS (e7dfd59039b06911cefa6758d3ac600a811cd72f), Firebase (700a7414d89ace90e24b0d2da3be1ce3e8642ace), catálogo (202a3613db1806aacfb40319d2e60d8f28968743).
Destino: weslheyn/Gestao-Coco-Bambu, módulo Caixa tem Supabase/auth; Eventos antigo usa Firebase Realtime Database compat 10.12.0, sem correspondência automática de tabelas Supabase.

| Área | Regras verificadas / prévia |
|---|---|
| Dashboard | Total estimado, gorjeta, almoço/jantar, ticket, conversão = fechado + realizado / total, semana, salão, pacote, dia, turno, status, meta. Corrigido o acréscimo fictício de R$1 para registros de valor zero e distribuição por salão por contagem. |
| Funil | Lead, Proposta enviada, Visita do espaço, Negociação 1/2, Reunião de alinhamento, Contrato enviado, Assinatura cliente/diretoria, Fechado, Realizado. Ordenação por recência, leads Forms priorizados, histórico de movimentações, arrastar nativo e touch. |
| Calendário | Mês, semana, dia, filtros e acesso ao evento. |
| Vendas | Data, horário, cliente, status, turno, pessoas, pacote, total, gorjeta. |
| Recuperação | Recuperação, Sem resposta, Cancelado, Perdido, Perdido/Cancelado; Recuperado retorna à Proposta enviada. WhatsApp desativado na prévia. |
| Clientes | Histórico derivado e cadastro independente com nome, contato, CPF/CNPJ, razão social, origem, data, pessoas, tags, observações e evento associado. Evento manual exige cliente cadastrado. |
| Pacotes | 12 pacotes reais de catálogo original, mínimo, duração, preço semana/fim de semana e taxa. |
| Agenda | Atividades, responsável, tipo, status, visibilidade pessoal/compartilhado; persistência local no original. Compartilhamento entre dispositivos não demonstrado no código. |
| Relatórios | CSV; integração Forms/Sheets existe no sistema original, mas o Apps Script citado não foi encontrado na árvore atual. Não simular sincronização. |

### Dados e integrações
Firebase `eventos_premium/eventos/{id}`: registros de eventos, datas, cliente, telefone, origem, unidade, tipo, turno, status, pacote, observações, timestamps, diretorias, contrato base/serviço/total, excedentes, extras dinâmicos, gorjeta e valor estimado/total.
Firebase `clientes_cadastro/{id}`: cadastro de clientes, dados fiscais e vínculo eventoId. Agenda, responsáveis e meta persistem localmente; catálogo definido no JS, sem dados reais de eventos embutidos.
Google Forms: status, origem, prioridade e deduplicação por telefone/email/data/tipo observados; implantação e regras do script externo ainda precisam de acesso ao Apps Script/Forms. O código de Eventos acompanha situação contratual e diretores; não foi localizada chamada de assinatura DocSales no módulo. Não confundir acompanhamento com geração automática.
Financeiro: A = pessoas * valor individual + taxa sobre base; excedentes = quantidade * valor individual + taxa; extras = soma de consumos + taxa; gorjeta = soma das três taxas; total = soma dos três subtotais com taxas. Mantidos campos e valores do catálogo. Não converter históricos por recalcular sem validação.

### Riscos do legado
- `saveAll` usa set na coleção completa, inclusive fallback ao falhar update; não transportar para operação de produção.
- Código original limpa caches, registra/desregistra service workers e remove chaves genéricas de armazenamento; removidos nesta prévia para proteger outros módulos.
- Patch 101 do histórico de clientes alterava apenas linhas visuais/registro local paralelo; removido. Editar cadastro real usa as ações de cadastro existentes.
- Dados fiscais e contatos são sensíveis; autenticação e regras Firebase e RLS precisam ser verificadas antes de acesso real. Não foram inspecionadas as regras de produção.
- Renderização usa templates legados; revisar escaping de todos os campos, IDs, exportação CSV e acesso antes de conectar registros reais. Não usar dados reais nesta prévia.
- Integrações e dados reais não migrados. Não houve teste de gravação em produção.

## Próxima etapa após aprovação da interface
1. Identificar autorização real, regras Firebase, proprietário do Apps Script e confirmação do fluxo Forms/Sheets. Backup imutável e contagem por ID/status sem copiar PII em Git.
2. Validar leitura em ambiente de homologação autorizado, com autenticação e mocks. Comparar IDs, campos, valores, históricos, clientes vinculados e catálogo. Não deduplicar registros de produção sem revisão.
3. Implementar adaptador autenticado de leitura e escrita individual com controle de concorrência, sem set de coleção inteira. Definir se o banco continuará Firebase ou será migrado via staging Supabase; não mudar silenciosamente.
4. Testar permissões, filtros, datas, cálculo em centavos, concorrência, perdas, Forms, recuperação, CSV, desktop e celular. Verificar calendário e estados do funil.
5. Somente com autorização: adicionar entrada Eventos ao menu principal, fazer merge e publicar. O módulo antigo permanece ativo até validação.


## Prévia premium v2 — 27/12/2026
- Identidade comum às nove áreas: espresso #2D1B12, cobre #B87936, dourado #D4AC67, off-white #F7F5F1; tema escuro, filtros e navegação responsiva.
- Funil com 11 etapas originais, cartões completos/compactos, Kanban/lista, salão, turno, convidado, valor, responsável, prazo de retorno, painel de detalhes, histórico e movimentações. WhatsApp é uma simulação sem envio.
- Salões preservados conforme cadastro original: Salão Vasto, Salão Barra, Salão Beira Mar, Varanda, Salão Barra + Beira Mar + Varanda e A definir. Disponibilidade verifica coincidência de data, turno e espaço, inclusive composição de salões; é um alerta, não bloqueio nem reserva confirmada. Não considera capacidade ou sobreposição por hora.
- Previsão de receita ponderada por probabilidades ilustrativas por etapa (10%, 25%, 35%, 45%, 55%, 65%, 80%, 90%, 95% para as etapas abertas); não representa calibração histórica.
- Funil, Calendário, Vendas e Dashboard usam o mesmo estado local; 16 oportunidades fictícias, armazenamento isolado, nenhum acesso Firebase/Supabase de produção. Catálogo de 12 pacotes original inalterado.
- Teste automatizado: `node modules/eventos/tests/preview.test.cjs` (Node, DOM simulado); valida nove renderizações, etapas, pacotes, filtros, movimentação/persistência, histórico, follow-up, disponibilidade, cálculos financeiros, previsão, WhatsApp simulado e tema. `node --check modules/eventos/eventos.js` valida sintaxe.
- Limitação: o navegador de teste local não tinha binário Chromium instalado. A validação visual real e gestos drag-and-drop nativos/touch ainda exigem revisão em navegador. A prévia HTML é navegável localmente; não é uma publicação.

## Homologação em navegador — 28/12/2026 (v3)
- Chrome real em prévia local isolada: desktop 1363 px e viewport responsivo de 390 × 844 px em iframe de teste. As nove áreas abriram nas duas larguras; 11 colunas do funil e 12 pacotes confirmados no DOM. Sem largura da página superior ao viewport; tabelas e funil podem rolar internamente.
- Drag-and-drop desktop real: Família Monteiro · 14 passou de Lead para Proposta enviada; previsão R$ 61.698,00 → R$ 64.113,38, Lead 2 → 1 e Proposta 2 → 3. Lista e cartões compactos exibiram 14 oportunidades (incluindo fechados/realizados). Histórico registrado e retorno vencido aumentou de 4 para 5.
- Filtro Salão Barra revelou quatro cartões, todos no salão selecionado. Consulta 02/01/2027: Salão Barra, jantar, e conjunto Barra + Beira Mar + Varanda, jantar: conflito com reserva; Varanda, almoço: outra negociação.
- No viewport móvel, mudança de etapa por lista para Visita do espaço; o mesmo evento apareceu em Vendas e no Calendário de janeiro de 2027 com histórico preservado. O menu móvel inicialmente falhava em cliques durante transição; removida transição e adicionado botão de fechar pelo fundo. Reteste das nove áreas aprovado.
- Meta anteriormente truncada: após correção e restauração fictícia, R$ 183.060 / R$ 150.000 = 122,04% (barra limitada visualmente, percentual não). Agora o rótulo indica referência mensal versus total do filtro. Horários dos dois exemplos de jantar corrigidos de 12:00 para 19:00 na semente fictícia; dados salvos previamente só mudam ao restaurar os exemplos.
- CSV agora respeita filtros, protege campos de texto que parecem fórmulas e exclui datas ausentes quando há filtro final. Testes de DOM simulado e sintaxe executados novamente; download CSV ainda requer conferência de arquivo em navegador.
- Limitações: largura móvel testada em iframe, não aparelho físico nem gesto touch nativo; não houve validação exaustiva de todos os CRUDs, Forms/Sheets, assinatura, WhatsApp real, permissões e concorrência. Nenhum acesso ao banco de produção, sem publicação.
