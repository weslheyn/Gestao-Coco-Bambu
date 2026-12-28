# Homologação — disponibilidade dos salões (28/12/2026)

## Diagnóstico no Supabase isolado
Projeto ACTIVE_HEALTHY; 766 linhas ep_records, 84 vínculos de conciliação, zero contratos/rascunhos e RLS ativo nas cinco tabelas públicas. A função ep-docsales-download v3 está ACTIVE, verify_jwt=true. Consultas somente leitura e agregadas.
- 97 funil: todos pendentes de confirmação de unidade. Campos de salão e turno preenchidos, porém parte usa valores indefinidos ou fora do vocabulário conhecido.
- 539 calendário: 385 Barra, 28 Recreio, 126 pendentes. Campos salão e turno vazios no modelo operacional; portanto registros históricos na mesma data não podem garantir ausência de conflito.
- 130 clientes, pendentes de classificação. Sem alterações ou fusões.

## Implementação
Consulta indicativa no Calendário e no formulário do Funil, independente dos filtros de pesquisa. Considera somente registros que o usuário autorizado tem acesso. Data ISO válida, unidade explícita, salão e turno conhecidos. Almoço, Jantar e Ambos; o conjunto Salão Barra + Beira Mar + Varanda sobrepõe seus componentes. Mesma data e unidade, mesmo espaço/turno: Fechado/Realizado = alerta de conflito; outros estágios ativos = negociação. Pendências de unidade, espaço ou turno, estados de recuperação não finais e legado sem informação suficiente geram conferência. Cancelado/Perdido/Perdido-Cancelado não sinalizam reserva; cliente/agenda são excluídos. Exclui o próprio evento na edição. Sem bloqueio, sem atribuição automática, sem declaração de salão livre; não consolida contagens do legado e funil como reservas únicas. Não é mecanismo transacional para evitar dupla reserva.

## Evidências
Node: sintaxe e testes operacionais passaram, inclusive conflitos, turnos disjuntos/ambos, salão composto, outra unidade, cancelamento, data inválida, registro histórico, pendência e exclusão do próprio registro.
Browser Chromium, 16 registros fictícios, mock e CSP sem rede: Calendário, Recreio 11/01/2027 Salão Barra Ambos → conflito 1; Recreio 06/01/2027 Varanda Ambos → conferência com 1 histórico; 01/02/2027 → sem conflito identificado nos dados visíveis. Formulário de edição mostra resultado e exclui o próprio evento. No iframe móvel 390px, conflito reproduzido, resultado com 309px e sem overflow horizontal da página. Não foi conectado ao banco durante a QA visual.
Não foi publicado nem houve mudança em banco, Caixa, main, Firebase, DocSales, contratos ou custos. OTP real e PDF real continuam pendentes; seleção das unidades/salões e regras operacionais precisam validação antes de afirmar disponibilidade garantida.
