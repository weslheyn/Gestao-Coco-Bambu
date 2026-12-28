# Homologação visual — 28/12/2026

## Escopo e isolamento
Browser Chromium em prévia local temporária, com 16 registros fictícios e mock de todas as requisições. CSP sem conexão externa; nenhum envio de e-mail, consulta de cliente real, operação de produção ou contrato real. Testes manuais no navegador e testes unitários Node. Não são testes do PDF real ou do OTP real.

## Evidências verificadas
- 9 áreas navegadas em desktop (1363 px) e largura móvel nominal 390 px; sem estouro horizontal da página ou dos valores financeiros. Painel de detalhes móvel ocupa 390/390 px, sem overflow.
- Funil: 11 colunas e 11 cartões com salão destacado; filtro Barra: 6 cartões; busca: 1 cartão.
- Arraste real no desktop: Lead de 1 para 0, Proposta de 1 para 2; histórico registrou a mudança. Movimentação via formulário no móvel também confirmada.
- Alteração fictícia para Fechado: Calendário e Vendas exibiram 1 registro correspondente; Dashboard: fechados 2 → 3, total R$ 30.250 → R$ 34.450, previsão atualizada.
- 12 pacotes listados.
- OTP simulado: solicitação e confirmação de código concluídas. Nenhum e-mail emitido.
- Consulta de status simulada e evento de download de PDF fictício capturado pelo navegador.
- Teste unitário `node modules/eventos/operacional/test_app.cjs`: PASS; sintaxe JavaScript verificada via Node.
- Correções: valores responsivos, filtros, painel lateral / tela inteira no celular, datas em pt-BR, identificação de salão, estado de navegação e login local de QA (HTTPS ou loopback).

## Limitações
Não houve publicação, teste em aparelho físico, envio de OTP real, assinatura ou download real de contrato. Dados históricos não foram usados no teste visual. Não houve alterações no banco nesta etapa. O acesso real exige prévia HTTPS autorizada e validação de e-mail; DocSales real exige um documento autorizado vinculado a evento para confirmar o download. A classificação de unidades pendentes e regras de disponibilidade operacional continuam sujeitas à validação.
