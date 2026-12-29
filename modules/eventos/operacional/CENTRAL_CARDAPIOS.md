# Central de cardápios — Eventos Premium — 29/12/2026

## Comportamento
- Central em Pacotes, mantendo os 12 nomes locais. Configuração de 8 categorias, seleções de opções oficiais do catálogo quando disponíveis, estado de rascunho e revisão ativa mediante confirmação da gerência. A operação Recreio pode ler versões ativas; somente gerência autorizada pode inserir revisões.
- Cada salvamento cria uma nova revisão. Não existe UPDATE/DELETE de revisões para operadores. Rascunho posterior não substitui a revisão ativa. Selecionar pacote no cadastro copia a revisão ativa mais recente naquele momento; a composição registrada no evento não depende dinamicamente do catálogo. O cardápio da O.S. lê o evento salvo. Preços, extras, contratos DocSales e dados históricos não são alterados pela central.
- Referências Pérola e Mini Coffee + Buffet continuam identificadas como referências não oficiais; sem dados verificados para os outros 10. Uma ativação local não é confirmação da composição pelo DocSales. Em indisponibilidade da central, não preencher referência automaticamente.

## Validação real (Supabase de homologação)
- Migração eventos_package_menu_revisions aplicada, usando permissões RLS existentes. SELECT por colunas sem expor autor; INSERT restrito e autoria derivada da sessão; sem UPDATE/DELETE. Chave primária composta e sequência validada.
- Teste SQL transacional com duas contas fictícias temporárias (gerência e operação), revertido ao final. Confirmou: gravação draft e active pela gerência; revisão fora da sequência rejeitada; opção oficial inexistente rejeitada; UPDATE/DELETE não autorizados; operação lê apenas ativos e não grava; conta não autorizada não lê/grava; anon não lê. O teste inicialmente constatou que o gerente real não possui e-mail confirmado, por isso não foi alterado nem usado para simular login.
- Leitura depois do rollback: 0 revisões, 0 contas fictícias, 0 permissões fictícias; originais: 97 funil, 539 calendário e 130 clientes, total 766. Advisor de segurança não retornou aviso referente à nova tabela; avisos anteriores fora do escopo foram preservados.

## Validação navegador (Chrome, prévia isolada fictícia)
- 12 cartões visíveis, referência identificada, ação de ativação inicialmente desabilitada.
- Gold fictício: rascunho 1, ativação 2 após marcar conferência; novo evento recebeu entrada e bebida da revisão 2; prévia interna exibiu os dois itens, emissão oficial desabilitada.
- Evento fictício salvo com Gold revisão 2. Ativação de revisão 3 com entrada diferente não alterou o evento anterior nem seus extras Chopp e Vinho na O.S.; novo cadastro carregou revisão 3.
- Mock em memória, sem API externa, sem dados reais. Testes Node de revisão ativa, rascunho, ausência de referência, proteção de snapshot e campos permitidos aprovados.
- Não foi feito login real, alteração de DocSales, emissão, publicação, ou modificação de Caixa/main/produção. A prévia temporária foi encerrada. Nenhum pacote real foi ativado. A composição oficial dos 12 pacotes continua pendente.
