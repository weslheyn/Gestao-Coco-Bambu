# Eventos Premium — modelo operacional de homologação

## Estado e limites
Projeto isolado Eventos-Premium-Homologacao (São Paulo; criação previamente aprovada a US$0/mês). Nunca executar este SQL no Caixa, Firebase ou produção. A rota `../homologacao.html` é independente da prévia fictícia original e usa REST/Auth do Supabase; não está publicada. Nenhuma chave secreta ou dado pessoal foi versionado; config.js contém unicamente a chave pública publicável do ambiente de teste e seu endpoint.

## Dados
A tabela ep_records projeta campos operacionais sem alterar os 767 registros do staging (766 registros e um objeto de metadados). O relacionamento pelo trio origem/chave/lote garante rastreabilidade. A cópia original mantém os campos não projetados. Não mesclar funil/calendário, não somar ambos para faturamento. Classificação de unidade somente quando o campo histórico coincide literalmente com Barra, Recreio ou nomes explícitos equivalentes após trim/lower; outros ficam pendentes para gerência. As 84 sugestões são copiadas para ep_links e decisões são separadas; nenhuma fusão é executada. Ambiguidades e conflitos de unidade não podem ser aceitos pela interface. Ainda é necessária análise humana de cada vínculo e classificação dos registros sem unidade confirmada.

## Segurança e login
A autorização é consultada em tabela privada ep_security.allowed_accounts, pelo UID do usuário Auth e email confirmado. Nenhuma autorização via user_metadata; anônimos sem grants, RLS para autenticados com permissão explícita. Gerência geral autorizada por SQL privado, sem endereço em arquivos versionados. Não cria conta automaticamente no banco por SQL: a conta inicial autorizada foi provisionada pela API administrativa do Supabase em 28/12/2026, sem confirmar e-mail nem disparar mensagem. O cadastro público e o login anônimo estão desativados; a interface solicita OTP com create_user=false. O primeiro acesso real exige a confirmação pelo titular e destino HTTPS autorizado. A sessão é somente memória; token do link removido do URL. Quatro sessões reais com contas artificiais passaram no teste de isolamento (ver relatório); o envio e recebimento real de e-mail e o login interativo do gerente continuam pendentes.

Regras: leitura por unidade, acesso geral a pendentes, alteração apenas funil/clientes/agenda, atualização com revisão concorrente, histórico gerado no banco. Calendário legado é somente leitura; o calendário atual é derivado do funil. Sem exclusão, sem mudança de unidade por operador, sem edição de metadados de origem. Ações disponíveis na rota autenticada: dashboard/estimativa, funil com arraste ou formulário, calendário mensal e tabela histórica separada, vendas, recuperação, clientes/vínculos, 12 pacotes originais, agenda (novas atividades), relatórios CSV. A prévia antiga mantém as demais funções demonstrativas; equivalência completa da experiência operacional ainda precisa de homologação.

## Contratos
O bucket legado eventos-contratos-private permanece privado, vazio e sem upload pelo cliente. Após a migração direct_download.sql, PDFs não são persistidos: o backend ep-docsales-download autentica a sessão, consulta o vínculo e o status no provedor e entrega o PDF em memória. Comunicação real com API DocSales confirmada, 13 modelos identificados, download de PDF fictício testado; nenhum contrato real enviado ou vinculado. A seleção final de modelo, o envio e o download real permanecem pendentes. Não inserir segredos no Git. Ver ../docs/HOMOLOGACAO_DOCSALES_2026-12-28.md e ../docs/HOMOLOGACAO_MODELOS_DOCSALES_2026-12-28.md.

## Evidências
- schema.sql aplicado com sucesso no Supabase isolado. 766 linhas operacionais, 84 sugestões pendentes, 767 linhas originais intactas, zero contratos; bucket public=false. O banco de produção não foi consultado ou alterado.
- test_security.sql executado em transação com rollback: identidades de teste simuladas no JWT; usuário não autorizado recebe zero linhas, Barra não lê outras unidades, gerência vê 766/84, criação e movimentação de evento fictício geram histórico/revisão, alteração desatualizada falha, vínculo ambíguo bloqueado, anon sem SELECT, sem DELETE ou INSERT de contrato para autenticados, bucket privado. Após rollback: zero usuários artificiais, zero registros de histórico artificial e 766/84 intactos.
- Advisor de segurança: 5 INFO por RLS sem política nas tabelas privadas, esperado; elas não são liberadas ao cliente. Ver https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy
- node test_app.cjs: passou. Valida etapas, nove áreas, filtros, cálculo sem somar calendário, CSV, patch sem modificações de identidade/unidade.
- node ../tests/preview.test.cjs: passou na prévia fictícia anterior (DOM simulado).
- test_browser.cjs preparado para Chromium local com API interceptada e dados fictícios. Tentativa não conseguiu iniciar o Chromium porque binário ausente; testes visuais desktop/celular executados posteriormente em prévia isolada; login real do gerente ainda pendente (ver ../docs/HOMOLOGACAO_VISUAL_2026-12-28.md). Nenhum dado real inserido no teste de navegador.

Não disponibilizar publicamente antes de concluir a homologação, revisar segurança/escopo, confirmar entrega Auth e assinatura DocSales e obter autorização.

## Disponibilidade dos salões
Consulta indicativa implementada no Calendário e no formulário do Funil. Não bloqueia reservas nem presume unidade de registros pendentes. Ver ../docs/HOMOLOGACAO_DISPONIBILIDADE_2026-12-28.md.
