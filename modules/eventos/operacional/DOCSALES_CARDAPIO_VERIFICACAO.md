# Verificação de cardápios — Recreio

## Evidência de leitura
- Consulta ao DocSales autenticado, sem salvar configurações, criar ou enviar documentos.
- O cadastro Serviços e Produtos lista 20 referências comerciais (Pérola, Bronze, Silver, Gold e Premium, com variantes de ano e dias da semana). No detalhe consultado do Pérola dias úteis 2027, a descrição está vazia e existe preço pontual.
- Campos Adicionais de Documento disponibiliza listas de valores múltiplos para entradas, arroz, saladas, proteínas, massas, buffet, sobremesas, coquetel, coffee break, bebidas e outras categorias.
- A minuta oficial identificada como Loja RECREIO usa `custom_tipo_servico`, `custom_tipo_cardapio`, `custom_entradas_checked` e `custom_bebidas_checked` (entre outras variáveis). O modelo apresenta as seleções contratadas; a leitura não demonstrou associação automática entre pacote e composição.
- A estrutura exportada do Firebase contém 97 eventos com campo pacote e finanças; não contém cadastro de composição no nó eventos_premium. Nenhum registro individual foi copiado.
- Busca por documentos de proposta de eventos do Recreio no Drive não retornou fonte adequada; sem resposta do suporte encontrada na busca de mensagens recentes.

## Comportamento implementado
- As seleções oficiais modificadas pelo operador atualizam a categoria operacional se estiver vazia ou refletir exatamente as escolhas anteriores, inclusive quando todos os itens são removidos.
- Se houver texto personalizado (porções, tempos, notas), a alteração exige escolha expressa entre sincronizar ou manter a descrição. Uma divergência editada não é salva silenciosamente.
- As revisões ativas da central permanecem independentes dos rascunhos e não alteram eventos históricos. A O.S. existente mantém seu snapshot.
- Não foram inventados nem ativados cardápios sem composição confirmada. A minuta oficial permanece dependente da API de geração nativa do DocSales; a prévia interna não substitui o contrato oficial.

## Verificações executadas
- `node --check app.js`: aprovado.
- `node test_menu.cjs`, `node test_package_menu.cjs`, `node test_menu_sync.cjs`: aprovados (testes locais de lógica, sem acesso a dados reais).
- Tentativa de teste com Chromium local: inicialização falhou por ausência do executável binário. Não se considera esta versão visualmente homologada por esse teste.

Escopo: branch migracao/eventos-preview, módulo Eventos somente. Não houve escrita em DocSales, Supabase, Firebase, Caixa ou main nesta etapa.

## Homologação de navegador — 29/12/2026

Código testado: blob `f064b3c843e711f9014e6b868bfe4b7c33970879` (commit `a128a0afc60c06f87d40793b440bfa24834a702e`).
Ambiente: prévia local isolada, transporte simulado, 16 registros fictícios iniciais; sem conexão operacional com Supabase ou DocSales. A prévia foi encerrada após os testes.

| Cenário | Resultado observado |
|---|---|
| Desktop: selecionar Água em novo evento | Campo Bebidas contratadas preenchido automaticamente |
| Desktop: adicionar Refrigerantes e remover Água | Resumo atualizado para cada alteração |
| Desktop: editar descrição personalizada e alterar seleção | Descrição preservada, advertência exibida |
| Desktop: salvar sem resolver divergência | Salvamento bloqueado com mensagem explícita |
| Desktop: atualizar descrição com seleções e salvar | Registro salvo, 17 registros fictícios; reabertura preservou Refrigerantes e Água |
| Desktop: criar O.S. | Revisão 1 criada, visualização salva contém os dois itens em linhas distintas |
| Desktop: aba Contrato | Ambas as bebidas exibidas na preparação; emissão oficial permanece bloqueada |
| Celular: iframe com viewport 390 × 844 px | Cadastro acessível, seleção e gravação simulada funcionais |
| Celular: novo evento, marcar Água e salvar sem clicar em sincronizar | O.S. do evento reaberto exibe Água automaticamente |

As verificações unitárias foram reexecutadas com sucesso. O teste de navegador complementa a tentativa anterior que não iniciou. Não valida emissão, assinatura, download real, catálogo oficial por pacote nem persistência em Supabase. Consulta recente ao suporte: mensagem enviada localizada; nenhuma resposta encontrada na busca. Nenhum contrato real foi criado ou enviado.
