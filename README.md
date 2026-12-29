# Painel Entressafra 26/27 – Rondon

Painel estático (HTML + JavaScript) com as abas Visão geral (prazo, custo, segurança e datas marco), Materiais, Cronograma, Custos, Comissionamento e Serviços terceiros.
O site (GitHub Pages ou Firebase Hosting) só tem o código. Os dados ficam no Firestore e só aparecem para contas Google liberadas, a não ser com o **acesso por link** aberto (veja abaixo).

## Arquivos do site

- `index.html`: o painel. Pede login com conta Google.
- `carregar-dados.html`: página do administrador para subir os arquivos da semana e liberar contas.
- `ponte.js`, `publicar/`: publicação a partir do painel (veja abaixo).
- `dash-lite.js`: faz os cálculos, desenha e guarda os filtros de cada pessoa no navegador.
- `materiais.js`, `orcamento.js`, `planejamento.js`, `cronograma.js`, `custos.js`, `comissionamento.js`, `visao.js`, `terceiros.js`: uma parte do painel cada.
- `firebase.js`, `fb-comum.js` e `firebase-config.js`: login e conexão com o Firestore.
- `firestore.rules` e `firebase.json`: regras do banco e configuração do Firebase Hosting.

Os arquivos de dados vêm num pacote separado e **não vão para o GitHub**. Eles entram pelo `carregar-dados.html`.

## Publicação a partir do painel

O HTML deste site vem do painel "Entressafra 26/27 – Rondon". O botão **Publicar no site**, no painel, grava um pedido; o Claude confere e sobe os arquivos.

- `publicar/montar.py`: junta o HTML do painel com a casca do site (`publicar/casca.html`, com o login) e reprova se houver nome completo, matrícula, e-mail, valor em R$ escrito, dado embutido, endereço externo ou acesso ao login. É um filtro, não uma garantia.
- `ponte.js`: liga o HTML do painel ao Firestore. Os lançamentos são feitos aqui no site, com conta liberada.
- `publicar/copiar_dados.py`: leva os lançamentos do site para a cópia mostrada no painel.
- `index.html` e os `.js` das abas são gerados. Não editar à mão: a próxima publicação substitui. Mudança na casca, na ponte ou no Firebase continua sendo feita aqui.

## 1. Firebase

1. No console do Firebase, crie um projeto (ou use um que já existe) e ative o **Firestore**.
2. Em **Authentication > Método de login**, ative o **Google**.
3. Em **Authentication > Configurações > Domínios autorizados**, adicione o endereço onde o painel vai ficar, por exemplo `seu-usuario.github.io`.
4. Em **Configurações do projeto > Seus apps**, adicione um app da Web e copie a configuração do SDK para `firebase-config.js`.
5. Publique as regras. Num projeto novo, use `firestore.rules` inteiro. Num projeto que já tem outras regras (como o "processo"), cole `firestore-trecho-entressafra.rules` dentro das regras atuais, sem apagar as que já existem.
6. Crie o seu acesso de administrador à mão, uma vez só: no Firestore, crie a coleção `esf2627_usuarios` com um documento cujo **ID é o seu e-mail Google em minúsculas** e um campo `admin` do tipo booleano igual a `true`.

### O que as regras permitem

| Coleção | Ler | Gravar |
|---|---|---|
| `esf2627_usuarios` | a própria conta, ou administrador | só administrador |
| `esf2627_dados` (arquivos da semana) | conta liberada | só administrador |
| `esf2627_orcamento_equipes` (equipe de cada linha do orçamento) | conta liberada | conta liberada, só o campo `equipe` |
| `esf2627_comissionamento_status` (situação marcada de cada etapa) | conta liberada | conta liberada, só `status` (Não iniciada, Em andamento, Concluída) |
| `esf2627_terceiros` (serviços terceiros e subitens) | conta liberada | conta liberada cria e edita; só administrador apaga |
| `esf2627_terceiros_fotos` (foto semanal de cada linha) | conta liberada | conta liberada envia; apaga quem enviou ou administrador |

Qualquer outra leitura ou gravação é recusada. O login exige conta Google com e-mail confirmado.

## Acesso por link (temporário)

Em `carregar-dados.html` > **Acesso por link**, o administrador abre o painel para qualquer pessoa com o endereço, só para leitura. Editar continua pedindo conta liberada.

- Quem não entra lê uma **cópia** (`esf2627_publico`, `esf2627_publico_terceiros` e `_fotos`). Os dados completos continuam fechados, então nada além da cópia pode ser lido direto do Firestore.
- Os campos que saem estão em `publico-campos.json`. Nome e matrícula da alocação viram um número, o nome das equipes sai com o nome do líder, o motivo de ausência vira só férias, feriado ou ausência, a descrição dos eventos de segurança não sai, e o campo `por` (e-mail) é retirado.
- **Valores em R$** só entram na cópia se a caixa for marcada. Sem ela, a aba Custos some e as colunas de valor não aparecem.
- A carga automática (`etl/publico.py`), a página de carga e as edições nos serviços terceiros mantêm a cópia em dia.
- **Para voltar ao normal:** botão "Fechar e voltar a exigir login". Fecha na hora e apaga a cópia. A lista de contas liberadas não muda.

## 2. GitHub Pages

1. Suba os arquivos do site para um repositório. Não suba a pasta de dados.
2. Em Settings > Pages, escolha a branch e a pasta raiz.
3. Abra o endereço, entre com a sua conta e confira se o painel abre vazio, sem erro de permissão.

## 3. Primeira carga de dados

1. Abra `carregar-dados.html` (link "Carregar dados" no topo do painel, só aparece para administrador).
2. Escolha todos os arquivos do pacote de dados de uma vez e clique em **Enviar**.
3. Confira a tabela "O que está carregado": cada linha mostra quantas linhas subiram e quando.
4. Em "Contas liberadas", libere o e-mail Google de cada pessoa da equipe. Marque "administrador" só para quem também vai carregar dados.

## Firebase Hosting (opcional, no lugar ou além do GitHub)

```
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy
```

## Atualização semanal

Abra `carregar-dados.html` e envie só o arquivo que mudou. Ele substitui o anterior por inteiro. Quem estiver com o painel aberto vê o novo dado ao recarregar a página, e a situação de cada linha do orçamento se recalcula a partir do follow-up novo. As equipes digitadas no orçamento continuam salvas.

O nome do arquivo diz para onde ele vai:

| Arquivo | O que é |
|---|---|
| `materiais.json` | follow-up de pedidos (ESR06015) |
| `orcamento.json` | orçamento de materiais (MIR01570), só quantidade acima de zero |
| `os.csv` | todas as OS da entressafra |
| `apontamento.csv` | apontamento de horas da semana |
| `custos.json`, `custos_materiais.json` | planilha de custos da indústria |
| `alocacao.json`, `excecoes.json`, `atividades.json`, `equipes.json` | plano de mão de obra e serviços |
| `comissionamento.json` | etapas, atividades e marcos da partida (aba Comissionamento e datas marco) |
| `seguranca.json` | eventos de segurança da entressafra (pilar Segurança) |

Os arquivos `.json` são gerados a partir das planilhas do sistema. `os.csv` e `apontamento.csv` podem ser preenchidos direto, mantendo os nomes das colunas da primeira linha (separador vírgula ou ponto e vírgula).

## Sem configuração

Com `firebase-config.js` vazio, o painel abre em modo de teste: lê uma pasta `data/` ao lado do `index.html` e guarda as equipes só no navegador. Serve para conferir no próprio computador, nunca para publicar.

## Carga automática dos relatórios (pasta `etl/`)

Leitores em Python dos PDFs que chegam pelo Teams. Cada um reconhece o relatório pelo código impresso no cabeçalho.

| Relatório | Leitor | Dataset no Firestore | Conferência feita com o PDF de 12/12/2026 |
|---|---|---|---|
| ESR06015, follow-up de pedidos | `etl/parsers/esr06015.py` | `materiais` | 1.247 linhas, nenhuma divergência linha a linha |
| MIR01570, orçamento | `etl/parsers/mir01570.py` | `orcamento` (quantidade acima de zero) | soma dos itens = Total Geral 5.324.114,53; os 69 centros de custo batem |
| MIR01550, atividades por equipe | `etl/parsers/mir01550.py` | `atividades_equipe` | 2.095 atividades; durações e pessoas batem com o Total Geral |

O MIR01550 lê as colunas pelo cabeçalho, então continua funcionando quando passar a trazer Nr. Os e Horas Gastas. O relatório de apontamentos ainda não existe; quando chegar, ganha um leitor em `etl/parsers/registro.py`.

Os dados **não** vão para este repositório, que é público. Ficam num repositório privado (ex.: `esf-dados`), com uma pasta por data (`AAAA-MM-DD/CODIGO.json`) e o arquivo `ids_orcamento.json`, que mantém o id `o#####` de cada linha do orçamento igual de uma carga para outra. O modelo do workflow desse repositório está em `etl/modelo-workflow-esf-dados.yml`.

```
pip install -r etl/requirements.txt
python -m etl.extrair relatorios/*.pdf --saida ../esf-dados      # grava os JSON do dia
python -m etl.carregar_firestore ../esf-dados --simular           # mostra o que gravaria
```

`carregar_firestore` grava `materiais`, `orcamento`, `atividades_equipe` e `mudancas` (o que mudou desde o relatório anterior: materiais novos ou com situação nova, itens novos no orçamento, atividades novas por equipe), no mesmo formato da página de carga.

O workflow `Teste da conexão com o Firebase` grava, lê e apaga três linhas fictícias em `esf2627_etl_teste`, para conferir o secret sem usar dados da usina.

### Arquivos prontos do painel (`painel/` no repositório de dados)

`comissionamento.json` e `seguranca.json` não vêm de PDF: ficam prontos na pasta `painel/` do repositório privado e são gravados por `python -m etl.carregar_json ../esf-dados` (use `--simular` para só conferir). Também podem ser enviados pela página de carga.

- `comissionamento.json`: `{"rows": [{"id", "tipo" (etapa, atividade ou marco), "titulo", "inicio", "fim" (AAAA-MM-DD), "dias", "area", "caldeiras", "bagaco_t", "marco", "risco", "obs", "fonte"}]}`. O `id` é a chave da situação marcada no painel; mantenha o mesmo id ao editar uma etapa.
- `seguranca.json`: `{"rows": [{"data": "AAAA-MM-DD", "tipo": "Acidente com afastamento" | "Acidente sem afastamento" | "Quase acidente" | ..., "descricao", "area"}]}`.

## Aba Serviços terceiros em RDN

- Cronograma com agrupadores (serviços) e subitens, Gantt semanal com previsto, realizado e linha de hoje, e filtro por setor.
- Qualquer conta liberada cadastra serviços e subitens ("+ Novo serviço", "+ Subitem"), lança duração (h), pessoas e % real na linha e registra fotos por semana em "Fotos". A foto é reduzida no navegador (até ~0,7 MB) e fica num documento do Firestore, sem precisar do Cloud Storage.
- HH previsto = duração em horas x pessoas. O serviço soma o HH das etapas.
- Para começar com a lista da folha, abra a aba com ela vazia e importe o arquivo `servicos-terceiros-rdn.json` (fica fora do GitHub, junto dos outros arquivos de dados).
- Regras novas: os blocos `esf2627_terceiros` e `esf2627_terceiros_fotos` em `firestore-trecho-entressafra.rules`. Sem elas publicadas, a aba mostra erro de permissão.
