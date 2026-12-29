# Cardápio automático por pacote — 29/12/2026

## Fonte e limites
Consulta somente leitura à tabela ep_docsales_catalog, projeto isolado. O snapshot contém 20 serviços e 12 opções do campo tipo_cardapio, além de domínios de entradas (48 opções), bebidas (39), camarão (37), sobremesa (14), coffee_break (15), buffet (32), buffet_infantil (29) e coquetel (18). A estrutura dos serviços contém id, code, name, price, active e price_source; não contém composição por pacote. O modelo contém id e name. Assim, as opções não comprovam quais itens integram cada pacote. Os 12 nomes locais não são necessariamente idênticos aos 12 nomes do DocSales.

Foram localizadas propostas comerciais de outra unidade (Barra) no Drive; não foram usadas para preencher Recreio. As duas referências já existentes no código (Pérola e Mini Coffee + Buffet) continuam identificadas como referências, não como padrões oficiais verificados. As associações de opções oficiais só são preenchidas quando a opção existente no catálogo corresponde de forma única ao item de referência; não se escolhe todo o domínio, nem se resolve uma ambiguidade por aproximação. Os demais dez pacotes locais permanecem sem composição oficial confirmada. Não foram alterados dados reais, configurações DocSales, preço, extras ou documentos; nenhum envio.

## Comportamento
- Seleção de um pacote com referência preenche alimentos e bebidas, abre a seção e atualiza a prévia de composição do contrato. A O.S. usa o evento salvo.
- Troca de pacote substitui o conteúdo automático não personalizado. Em alterações manuais ou dados previamente preenchidos, exige opção explícita de substituir ou manter como personalizado; salva apenas após resolver a escolha.
- Pacote sem referência não recebe alimentos do pacote anterior nem itens arbitrários. Seleções manuais continuam disponíveis.
- Campos de pagamento e extras financeiros não são alterados pela troca.

## Testes executados
Node: node --check app.js; node test_menu.cjs (PASS). Testes de domínio único, seleção ambígua ausente, pacote sem referência, proteção de texto e opções personalizadas, preservação de campos não relacionados.

Chrome em prévia local fictícia (sem conexão ao banco ou DocSales):
1. Novo evento: escolheu Pérola → entradas, pratos, sobremesa, bebidas, microfone e brinquedoteca preenchidos.
2. Trocou para Mini Coffee + Buffet → entradas, pratos, sobremesa, bebidas e mini coffee atualizados; microfone e brinquedoteca anteriores limpos.
3. Editou bebida manualmente, escolheu Gold → aviso e opção de manter personalizado; aba Contrato mostrou exigência de confirmar cardápio antes de salvar; emissão oficial desabilitada.
4. Acionou substituir → Gold sem dados confirmados mostrou campos vazios e aviso.
5. Evento fictício existente: mudança Pérola → Mini Coffee + Buffet, salvamento simulado e reabertura da O.S. confirmou cardápio atualizado, orçamento preservado R$ 4.495,07 e extras Chopp ×10 / Vinho ×2.
6. Sem geração oficial, sem envio e sem PDFs de contratos.

Não publicado. Pendente: obter a composição padrão de cada pacote no DocSales e validar emissão nativa.