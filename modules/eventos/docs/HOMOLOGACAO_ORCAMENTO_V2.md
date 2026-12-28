# Orçamento V2 — Recreio
- Cadastro distingue adultos e crianças no pacote e nos excedentes, com quantidade, valor unitário e taxa. Até cinco extras recolhíveis; cobrança por pessoa/unidade e taxa de 13% opcional por item. Total e convidados são derivados no Supabase. Valores infantis são manuais até confirmar regras de cada pacote.
- Registros e orçamentos anteriores permanecem intactos; revisão explícita antes de converter valores antigos. Formatos legados complexos não são convertidos automaticamente.
- Novas reservas somente Recreio: Salão Leblon, Salão Jeri, Leblon + Jeri, Loja inteira. Beira-Mar isolado rejeitado no banco. Disponibilidade indicativa por turno (horários de término ainda pendentes). Histórico acessível separadamente; salões antigos não remapeados.
- Prévia interna da composição financeira do contrato, não documento jurídico DocSales. Envio, assinatura individual, mensagens padrão, OS completa, pagamentos e quatro abas ainda pendentes.
- Node: testes existentes e novos aprovados; SQL transacional com usuários fictícios e rollback: total 4495,07 e 22 convidados; rejeição de 6 extras, adulteração de valor, Beira-Mar individual e nova reserva Barra, acesso cruzado. Compatibilidade V1: total 4066,31.
- Nenhum PDF persistido, nenhum contrato enviado, produção intocada.
