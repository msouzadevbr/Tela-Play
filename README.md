# TelaPlay+

O TelaPlay+ é a minha plataforma de streaming. Quem assiste só precisa de usuário e senha: entra e já encontra os canais, filmes e séries, com busca, perfis, Minha Lista e continuar assistindo.

O catálogo é um só para todo mundo e vem de um link só. Eu, como administrador, informo o link da lista (M3U, M3U Plus ou M3U8) uma vez, e o servidor separa filmes, séries e canais, organiza as temporadas e mantém tudo atualizado sozinho.

Dividi o projeto em três pastas, para ninguém precisar procurar onde fica cada coisa:

```
telaplay/
├── frontend/    o que aparece na tela
├── backend/     o servidor, com a API e as regras
└── database/    tudo que é do banco de dados
```

Neste README eu mostro como colocar para rodar, o que tem em cada pasta e onde mexer quando você quiser mudar alguma coisa.

## Rodando pela primeira vez

Você só precisa do [Node.js](https://nodejs.org), versão 22 ou mais nova. Para conferir a sua:

```bash
node -v
```

Baixe o projeto (clonando o repositório ou extraindo o zip) e abra o terminal na pasta principal, a que tem este README. **Todos os comandos são rodados daqui**, não de dentro das outras pastas.

**1. Instale as dependências**

```bash
npm install
```

Uma vez só basta. Ele instala o que as três pastas precisam.

**2. Crie o arquivo de configuração**

```bash
cp .env.example .env
```

No Prompt de Comando do Windows, use `copy .env.example .env`. Para rodar no seu computador não precisa mudar nada nele, os valores que já vêm funcionam.

**3. Ligue o sistema**

```bash
npm run dev
```

Abra http://localhost:5173 e pronto. Para desligar, aperte `Ctrl + C` no terminal.

## Entrando no sistema

Deixei duas contas de teste prontas:

| Conta | Usuário | Senha |
|---|---|---|
| Cliente | `teste` | `TelaPlay@2026` |
| Administrador | `admin.teste` | `AdminTelaPlay@2026` |

A de cliente também entra com o e-mail `teste@telaplay.test`. Ela tem dois perfis: `Teste`, que vê tudo, e `Infantil`, que só vê conteúdo com classificação Livre. Toda vez que o servidor liga, essas senhas voltam a ser as da tabela.

O catálogo começa vazio mesmo. Para ver funcionando:

1. Entre com `admin.teste` e abra **Administração**, no menu.
2. Cole o link da lista, clique em **Testar link** e depois em **Salvar e importar**.
3. Saia e entre com `teste`. O catálogo já está lá.

### O que o administrador faz

- **Fonte:** define o link, testa se ele responde, sincroniza na hora e escolhe o intervalo automático. Mostra quando foi a última sincronização, o erro, se houve, e quantos filmes, séries e canais existem.
- **Importações:** o histórico, com o que entrou, mudou e saiu em cada sincronização e quanto tempo levou.
- **Clientes:** cria as contas, troca senhas e bloqueia o acesso.
- **Configurações:** se qualquer pessoa pode criar conta. Isso vem desligado, só o administrador cria.

Para usar o seu próprio administrador, preencha `ADMIN_USERNAME` e `ADMIN_PASSWORD` no `.env` e reinicie. O de teste é desligado na hora.

## Configurando a fonte do catálogo

É um link só, com tudo dentro. O formato mais comum é este:

```
http://SERVIDOR/get.php?username=USUARIO&password=SENHA&type=m3u_plus&output=ts
```

Dá para configurar de dois jeitos:

- **Pelo painel**, em Administração, aba Fonte. É o mais simples.
- **Pelo `.env`**, preenchendo `CATALOG_SOURCE_URL` e reiniciando. Nesse caso o painel mostra a fonte, mas não deixa trocar. O `SYNC_INTERVAL_HOURS` faz o mesmo com o intervalo.

**Lista que já vem pronta:** o `.env.example` aponta para a lista do Brasil do [iptv-org](https://github.com/iptv-org/iptv), um projeto que reúne links públicos de TV. É só copiar o arquivo para `.env` e iniciar. Ela só tem canais ao vivo, então Filmes e Séries ficam vazios.

**Filtro de canais:** o iptv-org junta links enviados por colaboradores e não garante os direitos de cada canal. A lista do Brasil traz canais de TV paga que não parecem oficiais. Por isso deixei o `CATALOG_STREAM_HOSTS` preenchido, e só entram os canais transmitidos do domínio da própria emissora. Isso ajuda, mas não é autorização: antes de oferecer a clientes, confirme com cada canal se pode retransmitir. Para mudar, edite a linha e reinicie. Vazio, entra tudo o que estiver na lista. O filtro vale também para uma fonte definida no painel.

Se o link tiver usuário e senha, não se preocupe: ele fica só no servidor. Nem o painel mostra inteiro depois de salvo.

**Sincronizar:** acontece sozinho no intervalo escolhido, ou quando você clica em **Sincronizar agora**. Só o que mudou é regravado. Se a fonte falhar, o catálogo que já existia continua no ar e o sistema tenta de novo mais tarde.

**Séries:** os episódios são agrupados pelo nome. `Vila Nova S01E02`, `Vila Nova T01E02` e `Vila Nova 1x02` viram a série Vila Nova, temporada 1, episódio 2. Se a lista não diz a temporada ou o episódio, eu não invento: o item aparece dentro da série sem número.

**Trocar o link:** se for a mesma fonte com outra senha, Minha Lista e o progresso de todo mundo continuam. Se for outro servidor, os títulos antigos saem quando a nova importação termina.

## Como as três partes se conectam

```
navegador  →  frontend  →  backend  →  database
```

O frontend nunca fala direto com o banco. Quando o administrador define a fonte, por exemplo, acontece isto:

1. A tela manda o link para a API, que fica no backend.
2. O backend baixa a lista, confere cada registro, tira os repetidos, agrupa os episódios em séries e separa o que veio com problema.
3. O que é novo ou mudou é gravado no banco, e o que saiu da lista sai do catálogo.
4. Os títulos aparecem para todos os clientes.
5. No intervalo escolhido, o backend repete tudo sozinho. Se a fonte estiver fora do ar, o catálogo que já existia continua valendo.

No desenvolvimento são dois endereços: a tela na porta 5173 e o backend na 3333. Tudo que a tela pede em `/api` já é repassado para o backend, então você só precisa abrir o 5173.

### E a ordem para iniciar?

É banco, backend e frontend. Só que o banco é SQLite, ou seja, um arquivo, e não um programa que precisa ficar ligado. O backend cria esse arquivo e as tabelas sozinho quando inicia. Na prática sobram dois, e o `npm run dev` já liga os dois juntos.

Se preferir ver cada um no seu terminal:

```bash
# terminal 1, primeiro o backend
npm run dev:api

# terminal 2, depois o frontend
npm run dev:web
```

## O que tem em cada pasta

### `frontend/`

É a interface, feita em React com Vite.

```
frontend/
├── public/          logo e ícone
└── src/
    ├── pages/       uma tela por arquivo (Home, Player, Admin...)
    ├── components/  peças usadas em várias telas (menu, cards, banner)
    ├── services/    as chamadas para o backend
    ├── context/     o que o app inteiro usa: conta, perfil, Minha Lista
    ├── hooks/       funções de apoio das telas
    ├── data/        perguntas da Ajuda e ícones das categorias
    └── styles/      cores em tokens.css, o resto em app.css
```

Para trabalhar aqui, deixe o `npm run dev` rodando e edite. A tela atualiza quando você salva.

As chamadas para o servidor ficam todas em `services/api.js`. Se uma tela precisar de um dado novo, crie a função lá e use na tela, em vez de fazer a requisição direto no componente.

### `backend/`

É o servidor, em Node.js com Express.

```
backend/
├── src/
│   ├── routes/        os endereços da API
│   ├── validators/    confere os dados que chegam
│   ├── controllers/   recebe o pedido e devolve a resposta
│   ├── services/      as regras do sistema
│   ├── repositories/  as consultas ao banco
│   ├── models/        prepara os dados para a resposta
│   ├── middlewares/   login, limites e tratamento de erros
│   ├── config/        leitura do .env e logs
│   └── utils/         funções pequenas de apoio
├── tests/             testes
└── docs/              lista de endpoints e detalhes técnicos
```

Um pedido passa pelas pastas nessa ordem: rota, validação, controller, service e repository. Para criar algo novo na API, siga o mesmo caminho.

A leitura das listas está em `services/importPipeline.js`, e cada formato tem o seu leitor em `services/parsers/`. O que é filme, série ou canal, e o número do episódio, é decidido em `services/normalizer.js`. A configuração da fonte e a sincronização automática estão em `services/listService.js`, e a entrega dos vídeos em `services/streamService.js`.

Com o `npm run dev` ligado, o servidor reinicia sozinho quando você salva.

### `database/`

```
database/
├── migrations/     a estrutura das tabelas
├── seeds/          as contas de teste e o catálogo de demonstração
├── connection.js   abre o banco
├── migrate.js      aplica as migrations
└── data/           o arquivo do banco (aparece depois que você liga o sistema)
```

Para mudar uma tabela, **não edite uma migration que já existe**, porque ela não roda de novo em quem já tem o banco. Crie outra com o próximo número, por exemplo `migrations/004_minha_mudanca.sql`, e reinicie o backend. Se quiser só atualizar o banco, sem ligar o servidor:

```bash
npm run db:migrate
```

Os dados ficam em `database/data/`. Para fazer backup, desligue o sistema e copie essa pasta. Para começar do zero, desligue e apague a pasta, sabendo que as contas e a fonte vão junto.

## Onde eu mexo para...

| Quero mudar | Vou em |
|---|---|
| As cores | `frontend/src/styles/tokens.css` |
| Uma tela | `frontend/src/pages/` |
| O menu lateral ou o do celular | `frontend/src/components/Layout.jsx` |
| A área do administrador | `frontend/src/pages/Admin.jsx` e `AdminSources.jsx` |
| Os textos da Ajuda | `frontend/src/data/help.js` |
| Um endereço da API | `backend/src/routes/index.js` |
| O jeito de ler as listas | `backend/src/services/parsers/` e `normalizer.js` |
| Uma consulta ao banco | `backend/src/repositories/` |
| Uma tabela | uma nova migration em `database/migrations/` |
| As contas de teste | `database/seeds/test-account.js` |
| Como o vídeo toca no navegador | `frontend/src/services/playback.js` |
| O link da fonte, a porta, os limites | `.env` |

Para instalar uma biblioteca nova, diga para qual pasta ela vai. Continua sendo na pasta principal:

```bash
npm install nome-da-biblioteca -w frontend
npm install nome-da-biblioteca -w backend
```

## Comandos

| Comando | Para que serve |
|---|---|
| `npm install` | instala tudo |
| `npm run dev` | liga backend e frontend para trabalhar no código |
| `npm run dev:api` | liga só o backend |
| `npm run dev:web` | liga só o frontend |
| `npm run build` | gera a versão final da interface |
| `npm start` | liga a versão final em http://localhost:3333 |
| `npm run db:migrate` | cria ou atualiza o banco |
| `npm test` | roda os testes do backend |
| `npm run test:e2e` | abre o Chrome e testa o sistema pela tela (precisa do Chrome instalado) |

Os testes usam listas e vídeos de mentira, servidos pelo próprio computador. Nenhum deles acessa a sua fonte.

## Usando a versão final

O `npm run dev` é para programar. Para usar de verdade, gere a interface e ligue o servidor:

```bash
npm run build
npm start
```

Aí fica tudo em um endereço só, http://localhost:3333. Se você mudar algo no frontend, rode o `build` de novo.

Antes de colocar na internet, ajuste o `.env`:

- `ADMIN_USERNAME` e `ADMIN_PASSWORD`, com o seu usuário e uma senha só sua;
- `NODE_ENV=production`, que também desliga as contas de teste, já que as senhas delas estão aqui para todo mundo ver;
- `HOST=0.0.0.0`, para aceitar acesso de fora do seu computador;
- `TRUST_PROXY=1`, se tiver Nginx ou Cloudflare na frente.

E use HTTPS. Os vídeos passam pelo servidor, para ninguém ver o endereço da fonte, então escolha uma hospedagem com banda para isso. O `.env` e a pasta `database/data` ficam fora do Git de propósito, não suba nenhum dos dois.

## Se der erro

**`a porta 3333 já está em uso`**
O sistema já está ligado em outro terminal. Feche o outro ou troque o `PORT` no `.env`.

**Abri o localhost:3333 e só aparece "Não encontrado"**
Falta gerar a interface. Rode `npm run build` e ligue de novo. Se você está usando o `npm run dev`, o endereço certo é o 5173.

**A tela mostra "Não foi possível carregar", ou o terminal mostra `ECONNREFUSED 127.0.0.1:3333`**
O frontend está ligado, mas o backend não. Veja no terminal se o backend parou com algum erro e rode `npm run dev` de novo.

**O site abriu na porta 5174**
A 5173 estava ocupada e o Vite pegou a próxima. Funciona igual, é só usar o endereço que apareceu no terminal.

**`Configuração inválida (.env)`**
Tem algum valor errado no `.env`. A linha de baixo diz qual. Na dúvida, copie o `.env.example` de novo.

**`Cannot find module` ou `Cannot find package`**
As dependências não foram instaladas, ou o comando foi rodado na pasta errada. Volte para a pasta principal e rode `npm install`.

**O `npm install` falha no `better-sqlite3`**
Quase sempre é a versão do Node. Confira se é a 22 ou mais nova, apague a pasta `node_modules` e instale outra vez. Se você trocou de versão do Node depois de instalar, a solução é a mesma.

**No PowerShell: "a execução de scripts foi desabilitada neste sistema"**
É uma trava do Windows. Use o Prompt de Comando (cmd) no lugar.

**Não consigo entrar com a conta de teste**
Veja se o `.env` está com `NODE_ENV=production` ou `TEST_ACCOUNT=false`. Nos dois casos ela fica desligada. A de administrador também desliga quando você define `ADMIN_USERNAME` ou muda o `HOST`.

**Esqueci a senha do administrador**
Coloque uma senha nova em `ADMIN_PASSWORD`, no `.env`, e reinicie.

**Um cliente esqueceu a senha**
Em Administração, aba Clientes, clique em Editar e digite uma nova.

**Mudei o `.env` e nada aconteceu**
Ele só é lido quando o sistema liga, então reinicie. Se a variável começa com `VITE_` e você usa o `npm start`, rode o `npm run build` antes.

**O link da lista não é aceito**
O sistema só busca links públicos, com `http` ou `https`. Endereço da rede de casa, tipo `192.168...`, e `localhost` são bloqueados por segurança. Para testar com um servidor seu, durante o desenvolvimento, coloque o endereço dele em `LINK_DEV_ALLOW_PRIVATE` no `.env`, por exemplo `127.0.0.1:8080`.

**"Este endereço é uma transmissão de vídeo, não uma lista"**
Você colou o link de um canal só. O certo é o link da lista completa, aquele com `get.php` ou que baixa um arquivo com todos os títulos.

**A lista entrou, mas o vídeo não toca**
O player toca MP4, WebM, HLS (`.m3u8`) e MPEG-TS (`output=ts`). O que decide é o codec: H.264 com AAC funciona em qualquer navegador atual, já H.265 e áudio AC3 dependem do aparelho. MKV e AVI costumam falhar. No iPhone, prefira `output=m3u8`. Se aparecer "Título fora do ar", é a fonte que não respondeu, e muitas limitam quantas pessoas assistem ao mesmo tempo.

**Atualizei o sistema e o catálogo mudou**
Agora só uma fonte fica em uso. Se você tinha várias ativas, ficou a de link com mais títulos, e as outras estão em **Fontes guardadas**, na aba Fonte. É só ligar a que você quer. Os episódios soltos viram séries na primeira sincronização.

**O catálogo de demonstração aparece sem imagem e sem vídeo**
Os arquivos ficavam em um endereço do Google que saiu do ar. Por isso ele vem desligado, em Fontes guardadas.

## Para saber mais

- [backend/docs/API.md](backend/docs/API.md): todos os endpoints, com exemplos.
- [backend/docs/ARQUITETURA.md](backend/docs/ARQUITETURA.md): decisões técnicas, segurança e o que ainda falta.

Use só uma fonte que você tem autorização para transmitir.
