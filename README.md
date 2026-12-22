<<<<<<< HEAD
# TelaPlay+

O TelaPlay+ é a minha plataforma de streaming. Você envia uma lista (M3U, M3U8 ou JSON) ou cola um link, o sistema lê tudo, guarda no banco e monta o catálogo: canais, filmes, séries, busca, perfis, Minha Lista e continuar assistindo.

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

Deixei uma conta de teste pronta, não precisa se cadastrar:

- **E-mail:** `teste@telaplay.test`
- **Senha:** `TelaPlay@2026`

Ela tem dois perfis: `Teste`, que vê tudo, e `Infantil`, que só vê conteúdo com classificação Livre.

O catálogo começa vazio mesmo. Entre no perfil `Teste`, clique em **Adicionar lista ou link** e envie a sua lista. Depois disso, as listas ficam no menu do avatar, em **Minhas listas**.

Pode mexer à vontade: toda vez que o servidor liga, o e-mail e a senha dessa conta voltam a ser esses. As listas que você cadastrou continuam lá.

## Como as três partes se conectam

```
navegador  →  frontend  →  backend  →  database
```

O frontend nunca fala direto com o banco. Quando você envia uma lista, por exemplo, acontece isto:

1. A tela manda a lista para a API, que fica no backend.
2. O backend confere cada registro, tira os repetidos e separa o que veio com problema.
3. O que está certo é gravado no banco.
4. A tela pergunta ao backend como está indo e, quando termina, mostra o resultado.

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
    ├── pages/       uma tela por arquivo (Home, Player, Lists...)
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

A leitura das listas está em `services/importPipeline.js`, e cada formato tem o seu leitor em `services/parsers/`. Lista enviada e link passam pelo mesmo código, então o que você corrigir ali vale para os dois.

Com o `npm run dev` ligado, o servidor reinicia sozinho quando você salva.

### `database/`

```
database/
├── migrations/     a estrutura das tabelas
├── seeds/          a conta de teste e o catálogo de demonstração
├── connection.js   abre o banco
├── migrate.js      aplica as migrations
└── data/           o arquivo do banco (aparece depois que você liga o sistema)
```

Para mudar uma tabela, **não edite uma migration que já existe**, porque ela não roda de novo em quem já tem o banco. Crie outra com o próximo número, por exemplo `migrations/002_minha_mudanca.sql`, e reinicie o backend. Se quiser só atualizar o banco, sem ligar o servidor:

```bash
npm run db:migrate
```

Os dados ficam em `database/data/`. Para fazer backup, desligue o sistema e copie essa pasta. Para começar do zero, desligue e apague a pasta, sabendo que as contas e listas vão junto.

## Onde eu mexo para...

| Quero mudar | Vou em |
|---|---|
| As cores | `frontend/src/styles/tokens.css` |
| Uma tela | `frontend/src/pages/` |
| O menu lateral ou o do celular | `frontend/src/components/Layout.jsx` |
| Os textos da Ajuda | `frontend/src/data/help.js` |
| Um endereço da API | `backend/src/routes/index.js` |
| O jeito de ler as listas | `backend/src/services/parsers/` e `normalizer.js` |
| Uma consulta ao banco | `backend/src/repositories/` |
| Uma tabela | uma nova migration em `database/migrations/` |
| A conta de teste | `database/seeds/test-account.js` |
| Porta, limites e outras configurações | `.env` |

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

## Usando a versão final

O `npm run dev` é para programar. Para usar de verdade, gere a interface e ligue o servidor:

```bash
npm run build
npm start
```

Aí fica tudo em um endereço só, http://localhost:3333. Se você mudar algo no frontend, rode o `build` de novo.

Antes de colocar na internet, ajuste o `.env`:

- `NODE_ENV=production`, que também desliga a conta de teste, já que a senha dela está aqui para todo mundo ver;
- `HOST=0.0.0.0`, para aceitar acesso de fora do seu computador;
- `TRUST_PROXY=1`, se tiver Nginx ou Cloudflare na frente.

E use HTTPS. O `.env` e a pasta `database/data` ficam fora do Git de propósito, não suba nenhum dos dois.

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
Veja se o `.env` está com `NODE_ENV=production` ou `TEST_ACCOUNT=false`. Nos dois casos ela fica desligada.

**Mudei o `.env` e nada aconteceu**
Ele só é lido quando o sistema liga, então reinicie. Se a variável começa com `VITE_` e você usa o `npm start`, rode o `npm run build` antes.

**O link da lista não é aceito**
O sistema só busca links públicos, com `http` ou `https`. Endereço da rede de casa, tipo `192.168...`, e `localhost` são bloqueados por segurança. Nesse caso, baixe o arquivo e use **Enviar lista**.

**A lista entrou, mas o vídeo não toca**
O navegador toca MP4, WebM e `.m3u8`. MKV, AVI e TS costumam falhar. Também pode ser que o canal esteja fora do ar ou que a fonte não deixe tocar em outros sites.

**O catálogo de demonstração aparece sem imagem e sem vídeo**
Os arquivos ficavam em um endereço do Google que saiu do ar. Por isso ele vem desligado.

## Para saber mais

- [backend/docs/API.md](backend/docs/API.md): todos os endpoints, com exemplos.
- [backend/docs/ARQUITETURA.md](backend/docs/ARQUITETURA.md): decisões técnicas, segurança e o que ainda falta.

Use só listas e links que você tem autorização para acessar.
=======
# TelaPlay+ — Fase 1 (React + Vite)

Plataforma de streaming com duas experiências: **TV/Desktop** (sidebar recolhível) e **Android/Mobile** (barra inferior), sobre um mesmo Design System e uma mesma camada de dados.

## Como executar

```bash
npm install
cp .env.example .env      # opcional: e-mail do suporte
npm run dev               # http://localhost:5173
npm run build             # gera dist/ (estático, roteamento por hash)
```

O app precisa de **https ou localhost** (a senha é processada com Web Crypto).

---

## Relatório de entrega

### 0. Ponto de partida
O código-fonte original não foi enviado. Com a sua confirmação, o projeto foi **criado do zero**. Não houve auditoria, porque não havia código para auditar. As imagens de referência e a logo guiaram o visual.

### 1. O que foi feito no visual
- **Design System** em `src/styles/tokens.css`: cores (background, surface, surface elevated, primary, textos, bordas, status), escala tipográfica, espaçamentos de base 4, raios, sombras e tempos de animação.
- **Logo oficial** usada sem alteração. Só o fundo do arquivo foi recortado e escurecido, porque trazia pôsteres de anime de terceiros.
- **TV/Desktop:** sidebar com dois estados (expandida e só ícones com tooltip), transição de largura, estado ativo em vermelho e card Premium. Cabeçalho com busca, notificações e menu do perfil. Banner com crossfade, metadados, indicadores e setas. Carrosséis horizontais com setas.
- **Android:** layout próprio, sem reaproveitar o do desktop. Cabeçalho compacto, banner vertical (4:4,6) com gesto de deslizar, cards maiores para toque, grade de categorias 3×N e barra inferior flutuante respeitando `safe-area`.
- Microinterações: hover nos cards, menus, toasts, painel de ajuda e transição entre páginas. Tudo respeita `prefers-reduced-motion` e a opção "Reduzir movimento" nas Configurações.

### 2. O que funciona de verdade
| Recurso | Situação |
|---|---|
| Cadastro, login, logout, rotas protegidas, sessão persistida | ✅ local |
| Alterar nome, e-mail e senha; listar e encerrar sessões | ✅ local |
| Perfis (até 5): criar, editar, excluir, cor, perfil infantil, classificação máxima, autoplay | ✅ |
| Controle de classificação por perfil (catálogo, detalhes e player bloqueiam títulos acima do limite) | ✅ |
| Minha Lista por perfil (banner, cards e detalhes) | ✅ |
| Progresso e Continuar assistindo (posição, duração, %, data, retomar, remover) e histórico | ✅ |
| "Porque você assistiu…" e "Conteúdos semelhantes" (gêneros do histórico real) | ✅ |
| Busca por título, ator, diretor, gênero e ano, com sugestões, histórico, filtro de categoria e estado vazio | ✅ |
| Player: play/pause, ±10 s, volume, barra com buffer e arraste, tela cheia, velocidade, recomeçar, PiP, "A seguir" com contagem, atalhos de teclado, auto-ocultar, toque duplo no mobile, estados de carregando/erro/offline/indisponível | ✅ |
| Legendas no player | ✅ aparecem quando o título tem faixas (os títulos atuais não têm) |
| Ajuda e Suporte: FAQ pesquisável por categoria, ajuda contextual (login, player, ao vivo, configurações, premium), formulário com protocolo | ✅ |
| Atalho **?** no player: pausa o vídeo, abre o painel dentro do player (também em tela cheia) e retoma do mesmo ponto | ✅ |
| Notificações a partir de eventos reais (ex.: item adicionado à lista): marcar como lida, excluir | ✅ |

### 3. Conteúdo do catálogo
Para não inventar dados, o catálogo usa **conteúdo real e de distribuição livre**: os filmes abertos da Blender Foundation (Sintel, Tears of Steel, Big Buck Bunny e Elephants Dream, sob CC-BY) e os clipes públicos de teste do Google. A classificação indicativa desses títulos é **sugerida** e está marcada assim na interface. Não há "Top 10" nem "Em alta", porque ainda não existem dados de audiência reais.

### 4. Integrações usadas
- Vídeos e imagens: bucket público `commondatastorage.googleapis.com/gtv-videos-bucket`.
- Fonte Inter (Google Fonts).
- Dependências: só `react`, `react-dom` e `react-router-dom`.

### 5. O que depende de backend
Tudo está em `src/services/api.js`. Todas as funções já são assíncronas, então a troca por chamadas HTTP não muda a interface.
- **Contas, perfis, lista, progresso e notificações** ficam hoje no `localStorage` do aparelho. É preciso um servidor para sincronizar entre dispositivos e para ter segurança real das contas. O hash SHA-256 local não substitui autenticação no servidor.
- **Recuperação de senha:** depende de envio de e-mail. A tela explica isso; o recurso não é simulado.
- **Atendimento humano:** defina `VITE_SUPPORT_EMAIL`. O formulário gera o protocolo e abre o e-mail do usuário já preenchido. Sem a variável, o app avisa que o canal não está configurado.

### 6. O que ainda falta (Fases 2 e 3)
- **TV ao vivo e EPG:** a tela existe, mas fica vazia até haver fontes autorizadas. Nenhum canal foi inventado.
- **Séries, temporadas e episódios:** o modelo `type: 'serie'` e a categoria já existem. Faltam conteúdo e a tela de episódios.
- **Troca de qualidade e de faixa de áudio:** exige HLS/DASH (ex.: `hls.js`). O menu mostra a versão única atual.
- Sistema de chamados com status, assistente de IA, painel administrativo, PIN parental, Downloads (exige app nativo e licenças), planos Premium e pagamentos.
- App Android nativo (sugestão: Capacitor sobre este mesmo build).

### 7. Testes feitos
Automatizados com Playwright e Chrome headless (`1600×900`, `390×844` e `320×640`):
- Redirecionamento sem login, cadastro, criação de perfil infantil e seleção de perfil.
- Home e Minha Lista pelo banner. Sidebar recolhida e expandida.
- Busca "ian hu": sugere "Ian Hubert" e retorna *Tears of Steel*. Estado vazio confirmado.
- Player: autoplay, avanço pelo teclado, **ajuda pausa e retoma o vídeo**, progresso salvo e então "Continuar assistindo" e "Porque você assistiu…" aparecem na home.
- Perfil infantil: *Sintel* (12) bloqueado; em Filmes, só *Big Buck Bunny*.
- Sem rolagem horizontal da página em 390 px e 320 px. Nenhum erro de JavaScript no console.

### 8. Problemas encontrados
- O ambiente de teste não acessava o domínio do Google. Por isso o player foi validado com um vídeo local servido no lugar das URLs reais. **Falta confirmar a reprodução dos arquivos reais no seu navegador.**
- O arquivo da logo vem com pôsteres de terceiros ao fundo. Vale exportar uma versão com fundo transparente (PNG/SVG).
- As miniaturas do bucket do Google têm baixa resolução para o banner grande. Com conteúdo próprio, use imagens de 1920 px ou mais.

### 9. Próximos passos sugeridos
1. Backend (pode ser Flask/Spring Boot + PostgreSQL) implementando as funções de `api.js`.
2. Catálogo próprio com conteúdo licenciado e HLS (qualidade, áudio e legendas).
3. Séries e episódios, depois TV ao vivo e EPG com fontes autorizadas.
4. Chamados, assistente e painel administrativo.
5. Empacotar para Android com Capacitor.

## Estrutura
```
src/
  styles/tokens.css    Design System (tokens)
  styles/app.css       componentes e layouts
  data/catalog.js      catálogo licenciado + categorias
  data/help.js         base da Central de Ajuda
  services/api.js      camada de dados (trocar por backend)
  context/AppContext   estado global (conta, perfil, lista, progresso)
  components/          Layout (sidebar, topbar, bottom nav), Hero, Row, Cards, HelpPanel, Icon
  pages/               Auth, Profiles, Home, Browse, Details, Player, Search, MyList, Settings, Help, Info
```
>>>>>>> 6aa6ae258eb01abfec15b28e9f41fb17bbcd03e5
