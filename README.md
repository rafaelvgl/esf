# Painel Entressafra 26/27 – Rondon

Painel estático (HTML + JavaScript) com as abas Follow-up de materiais, Cronograma de serviços e Custos.
O site (GitHub Pages ou Firebase Hosting) só tem o código. Os dados ficam no Firestore e só aparecem para contas Google liberadas.

## Arquivos do site

- `index.html`: o painel. Pede login com conta Google.
- `carregar-dados.html`: página do administrador para subir os arquivos da semana e liberar contas.
- `dash-lite.js`: faz os cálculos, desenha e guarda os filtros de cada pessoa no navegador.
- `materiais.js`, `orcamento.js`, `planejamento.js`, `cronograma.js`, `custos.js`: uma parte do painel cada.
- `firebase.js`, `fb-comum.js` e `firebase-config.js`: login e conexão com o Firestore.
- `firestore.rules` e `firebase.json`: regras do banco e configuração do Firebase Hosting.

Os arquivos de dados vêm num pacote separado e **não vão para o GitHub**. Eles entram pelo `carregar-dados.html`.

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

Qualquer outra leitura ou gravação é recusada. O login exige conta Google com e-mail confirmado.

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

Os arquivos `.json` são gerados a partir das planilhas do sistema. `os.csv` e `apontamento.csv` podem ser preenchidos direto, mantendo os nomes das colunas da primeira linha (separador vírgula ou ponto e vírgula).

## Sem configuração

Com `firebase-config.js` vazio, o painel abre em modo de teste: lê uma pasta `data/` ao lado do `index.html` e guarda as equipes só no navegador. Serve para conferir no próprio computador, nunca para publicar.
