# API do TelaPlay+

Base: `/api`. Requisições e respostas em JSON (UTF-8).

## Convenções

**Sessão.** O login grava o cookie `telaplay_session`. Tudo exige sessão, exceto `GET /health`, `GET /auth/options`, `POST /auth/register` e `POST /auth/login`.

**Perfil.** O cabeçalho `X-Profile-Id` (opcional) aplica a classificação indicativa do perfil às consultas e define quem recebe as notificações.

**Sucesso**

```json
{ "success": true, "message": "OK", "data": {}, "meta": { "total": 120, "page": 1, "limit": 40, "pages": 3 } }
```

`meta` só aparece em respostas paginadas (`?page=1&limit=40`, limite máximo 100).

**Erro**

```json
{
  "success": false,
  "message": "Dê um nome ao perfil.",
  "error": { "code": "DADOS_INVALIDOS", "details": [{ "field": "name", "message": "Dê um nome ao perfil." }], "requestId": "5cf2a146-…" }
}
```

| HTTP | Quando |
|---|---|
| 200 / 201 / 202 | concluído / criado / aceito, em processamento |
| 400 | dados inválidos |
| 401 | sem sessão ou credenciais incorretas |
| 403 | bloqueado pela classificação do perfil, área do administrador, conta sem acesso ou origem não permitida |
| 404 | não existe ou pertence a outra conta |
| 409 | conflito: em processamento, limite de perfis, fonte definida no `.env`, série no lugar de episódio |
| 413 | conteúdo grande demais |
| 422 | formato incompatível ou link não permitido |
| 429 | limite de requisições |
| 500 | erro interno |
| 502 | a fonte do vídeo não respondeu |

## Catálogo

| Método e rota | Descrição |
|---|---|
| `GET /catalog` | Todos os títulos, com filtros |
| `GET /catalog/movies` · `/catalog/series` · `/catalog/live-tv` | O mesmo, só filmes, séries ou canais |
| `GET /search?q=` | Pesquisa. Mesmos parâmetros de `/catalog` |
| `GET /search/suggestions?q=` | Sugestões (mínimo de 2 caracteres) |
| `GET /catalog/categories` | Categorias com contagem. `?type=canal` limita ao tipo |
| `GET /catalog/categories/:id` | Nome da categoria |
| `GET /catalog/:id` | Detalhes de um título, série ou episódio |
| `GET /catalog/:id/similar` | Semelhantes |
| `GET /catalog/:id/next` | Próximo a reproduzir, ou `null`. Em episódios, o seguinte da série |
| `GET /catalog/series/:id/seasons` | `[{ "season": 1, "episodes": 10 }]`. `season: null`: a lista não informou a temporada |
| `GET /catalog/series/:id/episodes` | Episódios em ordem. `?season=1`, ou `?season=sem` para os sem temporada; `page`, `limit` |
| `GET /catalog/episodes/:id` | Um episódio, com a série (`series`) e o próximo (`next`) |
| `GET /catalog/home` | Fileiras da tela inicial |
| `GET /catalog/version` | Muda quando o catálogo muda |

Parâmetros das listagens: `q`; `field` (`todos`, `titulo`, `ator`, `diretor`, `genero`, `ano`); `category`; `type` (`canal`, `filme`, `serie`, `curta`); `sort` (`recentes`, `az`, `ano`); `page`; `limit`. A busca por título também encontra a série pelo nome de um episódio.

`GET /api/search?q=vila`:

```json
{
  "success": true,
  "message": "OK",
  "data": [{
    "id": "c2cefc69-…", "kind": "series", "title": "Vila Nova", "type": "serie", "image": "/media/c2cefc69-…/image",
    "year": null, "duration": null, "rating": null, "synopsis": null, "seasonCount": 2, "episodeCount": 12,
    "genres": ["Séries | Drama"], "cast": [], "director": [], "audio": [], "subtitles": [], "quality": [], "addedAt": "2026-12-22T02:03:21.637Z"
  }],
  "meta": { "total": 1, "page": 1, "limit": 40, "pages": 1 }
}
```

`kind` é `title` (filme, canal ou curta), `series` ou `episode`. As listagens trazem títulos e séries; os episódios ficam nas rotas da série e têm `seriesId`, `seriesTitle`, `season`, `episode` e `episodeTitle`. O que a lista não informa vem como `null` ou vazio.

O catálogo é o mesmo para todas as contas. `image` e `src` que começam com `/media/` são relativos à base da API.

## Reprodução

`GET /player/:id` diz ao player como tocar o título. Para uma série, a resposta é `409 ESCOLHA_UM_EPISODIO`.

```json
{ "success": true, "message": "OK", "data": { "id": "9b1f…", "title": "Canal Um", "type": "canal", "live": true, "stream": "ts", "container": "ts", "src": "/media/9b1f…/play" } }
```

`stream`: `hls` (playlist `.m3u8`), `ts` (MPEG-TS contínuo) ou `file` (MP4, WebM...). Vem do endereço do vídeo; se ele não tem extensão, o servidor lê os primeiros bytes uma vez.

| Método e rota | Descrição |
|---|---|
| `GET /media/:id/play` | Vídeo, repassado pelo servidor. Aceita `Range`. Em HLS, devolve a playlist com os endereços cifrados |
| `GET /media/:id/play/:token` | Trechos e variantes do HLS |
| `GET /media/:id/image` | Capa, quando ela fica no servidor da fonte ou o endereço tem parâmetros |

Se a fonte falhar, a resposta é `502 TITULO_INDISPONIVEL`, sem detalhes. Com `PLAYBACK_MODE=direct`, `src` traz o endereço original.

## Sistema

| Método e rota | Descrição |
|---|---|
| `GET /health` | Situação do servidor e do banco (público) |
| `GET /auth/options` | `{ "registration": false }`: se o cadastro aberto está ligado (público) |

## Conta

| Método e rota | Corpo |
|---|---|
| `POST /auth/register` | `{ "name", "username", "email", "password" }`. Só com o cadastro aberto; senão, `403 CADASTRO_FECHADO` |
| `POST /auth/login` | `{ "login", "password" }`. `login` é o usuário ou o e-mail |
| `POST /auth/logout` | |
| `GET /me` · `PATCH /me` | `{ "name", "username", "email" }` |
| `PUT /me/password` | `{ "current", "next" }` |
| `GET /me/sessions` · `DELETE /me/sessions` | `DELETE` encerra as outras sessões |

`POST /auth/login` responde:

```json
{ "success": true, "message": "Sessão iniciada", "data": { "id": "89e0fdfe-…", "name": "Ana", "username": "ana", "email": null, "role": "client", "createdAt": "2026-12-22T02:01:54.087Z" } }
```

## Perfis

| Método e rota | Corpo |
|---|---|
| `GET /profiles` · `POST /profiles` | `{ "name", "color": "#e50914", "kids", "maxRating": "L\|10\|12\|14\|16\|18", "autoplay" }` |
| `PATCH /profiles/:id` · `DELETE /profiles/:id` | qualquer campo acima |

As rotas abaixo começam com `/profiles/:profileId`:

| Método e rota | Descrição |
|---|---|
| `GET /my-list` | Minha Lista |
| `PUT` · `DELETE /my-list/:contentId` | Adiciona · remove |
| `GET /progress` · `DELETE /progress` | Histórico · apaga tudo |
| `PUT /progress/:contentId` | `{ "position": 120.5, "duration": 596 }`, em segundos |
| `POST /progress/:contentId/hide` | Tira de "Continuar assistindo" |
| `GET` · `POST` · `DELETE /searches` | Buscas recentes. `POST`: `{ "term" }` |
| `GET /notifications` · `POST /notifications/read` · `DELETE /notifications/:id` | Notificações |
| `GET` · `POST /support-requests` | `{ "category", "subject", "description", "email", "context" }` |

## Administração: fonte

Exige conta com `role: "admin"`. Para as demais, a resposta é `403 ACESSO_RESTRITO`.

| Método e rota | Descrição |
|---|---|
| `GET /admin/source` | A fonte em uso, com situação, última sincronização e totais; e o que está travado pelo `.env` |
| `PUT /admin/source` | Define ou troca o link (`url`) e importa; ou altera só `name` e `refreshIntervalHours` |
| `POST /admin/source/check` | A fonte responde? Lê só o começo, sem importar. Com `{ "url" }`, testa outro link |
| `POST /admin/source/sync` | Sincroniza agora |
| `GET /admin/sources` | Todas as fontes: a em uso (`active: true`) e as guardadas |
| `GET /admin/sources/:id` | Detalhes e categorias |
| `PATCH /admin/sources/:id` | `{ "active": true }` passa a usar uma fonte guardada e desliga a atual; `false` desliga |
| `DELETE /admin/sources/:id` | Remove a fonte e os títulos dela |
| `GET /admin/sources/:id/contents` | Conteúdos. Filtros: `q`, `category`, `sort`, `page`, `limit` |
| `GET /admin/sources/:id/imports` | Histórico da fonte |

### Definir a fonte

```http
PUT /api/admin/source

{ "url": "http://SERVIDOR/get.php?username=USUARIO&password=SENHA&type=m3u_plus&output=ts", "refreshIntervalHours": 12 }
```

`name` e `refreshIntervalHours` são opcionais; `0` significa só manual. Resposta `202`, com `Location: /api/admin/imports/<id>` (campos resumidos):

```json
{
  "success": true,
  "message": "Fonte definida; importação iniciada",
  "data": {
    "source": { "id": "6dec1859-…", "name": "SERVIDOR", "sourceUrl": "http://SERVIDOR/•••", "status": "processing", "refreshIntervalHours": 12, "itemCount": 0 },
    "lockedUrl": false, "lockedInterval": false, "defaultIntervalHours": 12, "minIntervalHours": 1,
    "run": { "id": "df804856-…", "status": "pending", "progress": 0 }
  }
}
```

Com `CATALOG_SOURCE_URL` no `.env`, trocar, ligar ou remover responde `409 FONTE_NO_ENV`. Com `SYNC_INTERVAL_HOURS`, mudar o intervalo responde `409 INTERVALO_NO_ENV`.

### Verificar a fonte

```json
{ "success": true, "message": "OK", "data": { "ok": false, "ms": 84, "code": "FONTE_INDISPONIVEL", "message": "A fonte respondeu com erro (HTTP 503)." } }
```

### Formatos aceitos

- **M3U, M3U Plus e M3U8 de catálogo:** `#EXTINF` com `tvg-id`, `tvg-name`, `tvg-logo`, `group-title`, `genre`, `tvg-type`, `tvg-language`, `tvg-country`, `tvg-description`, `year`, `cast`, `director`, `parental-rating`; também `#EXTGRP` e listas só com endereços. Os demais atributos ficam guardados no banco.
- **M3U8 de um vídeo (HLS):** não é catálogo. Como fonte, é recusado com `TRANSMISSAO_UNICA`; como endereço de um título, toca normalmente.
- **JSON:** um array, ou um objeto com `items`, `contents`, `channels` ou `data`. Cada registro precisa de nome (`title`, `name` ou `nome`) e endereço (`url`, `src` ou `link`).

## Administração: importações

| Método e rota | Descrição |
|---|---|
| `GET /admin/imports` | Histórico |
| `GET /admin/imports/:id` | Andamento e resultado |

```json
{
  "success": true,
  "message": "Fonte processada com sucesso",
  "data": {
    "id": "df804856-…", "listId": "6dec1859-…", "listName": "Principal", "origin": "link", "trigger": "initial",
    "status": "success", "phase": null, "progress": 100, "format": "m3u",
    "total": 10, "processed": 6, "duplicated": 1, "rejected": 3, "stored": 6, "added": 6, "updated": 0, "removed": 0, "unchanged": false, "durationMs": 1240,
    "byType": { "canal": 2, "filme": 2, "serie": 2 },
    "issues": [{ "line": 16, "title": "Canal Sem Endereço", "reason": "Registro sem endereço" }],
    "error": null
  }
}
```

- `status`: `pending`, `running`, `success` ou `error`. Consulte a cada 1 a 3 segundos até terminar.
- `phase`: `baixando`, `lendo` ou `salvando`.
- `total` = `processed` + `duplicated` + `rejected`. `stored` é o total no catálogo ao final. A série em si não conta, só os episódios.
- `added`, `updated` e `removed`: o que entrou, mudou e saiu em relação à sincronização anterior.
- `trigger`: `initial`, `manual` ou `scheduled` (automática).
- `unchanged`: a fonte informou que nada mudou.
- `issues` traz até 50 registros não aproveitados.
- Em falhas, `error.code` pode ser `FONTE_INDISPONIVEL`, `FALHA_CONEXAO`, `TEMPO_ESGOTADO`, `ACESSO_NEGADO`, `RESPOSTA_VAZIA`, `FORMATO_INCOMPATIVEL`, `FORMATO_INVALIDO`, `TRANSMISSAO_UNICA`, `LISTA_VAZIA`, `SEM_REGISTROS_VALIDOS`, `NENHUM_PERMITIDO`, `LISTA_GRANDE_DEMAIS`, `LINK_NAO_PERMITIDO`, `REDIRECIONAMENTOS_DEMAIS`, `INTERROMPIDO` ou `ERRO_INTERNO`.

## Administração: sistema e clientes

| Método e rota | Descrição |
|---|---|
| `GET /admin/overview` | A fonte em uso (como em `/admin/source`), totais do catálogo e clientes |
| `GET /admin/settings` · `PATCH /admin/settings` | `{ "openRegistration" }` |
| `GET /admin/users` | Contas. Filtros: `q`, `page`, `limit` |
| `POST /admin/users` | `{ "name", "username", "password", "email"?, "role"?: "client" ou "admin" }` |
| `PATCH /admin/users/:id` | Qualquer campo acima e `active`. Trocar a senha ou bloquear encerra as sessões da conta |
| `DELETE /admin/users/:id` | Exclui a conta, os perfis e a biblioteca dela |

```json
{ "success": true, "message": "OK", "data": {
  "source": { "name": "Principal", "status": "ready", "lastProcessedAt": "2026-12-23T16:26:00.000Z", "nextRefreshAt": "2026-12-23T17:26:00.000Z" },
  "lockedUrl": false, "lockedInterval": false, "defaultIntervalHours": 12, "minIntervalHours": 1,
  "contents": { "total": 6, "channels": 1, "films": 3, "series": 1, "episodes": 2, "shorts": 0 },
  "clients": { "total": 2, "active": 2 } } }
```

## Exemplo com curl

```bash
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"login":"chefe","password":"minha-senha"}' http://localhost:3333/api/auth/login

curl -b cookies.txt -H 'Content-Type: application/json' \
  -X PUT -d '{"url":"https://exemplo.com/lista.m3u"}' http://localhost:3333/api/admin/source

curl -b cookies.txt -X POST http://localhost:3333/api/admin/source/sync
```
