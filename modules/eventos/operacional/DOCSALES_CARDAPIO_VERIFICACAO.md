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
