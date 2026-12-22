# API do TelaPlay+

Base: `/api`. Requisições e respostas em JSON (UTF-8).

## Convenções

**Sessão.** O cadastro e o login gravam o cookie `telaplay_session`. Tudo exige sessão, exceto `GET /health`, `POST /auth/register` e `POST /auth/login`.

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
| 403 | bloqueado pela classificação do perfil ou origem não permitida |
| 404 | não existe ou pertence a outra conta |
| 409 | conflito: já cadastrado, em processamento, limite de perfis |
| 413 | conteúdo grande demais |
| 422 | formato incompatível ou link não permitido |
| 429 | limite de requisições |
| 500 | erro interno |

## Listas

| Método e rota | Descrição |
|---|---|
| `POST /lists/upload` | Recebe uma lista diretamente |
| `POST /lists/link` | Recebe um link |
| `GET /lists` | Listas cadastradas, com o último processamento |
| `GET /lists/:id` | Detalhes e categorias da lista |
| `PATCH /lists/:id` | Altera `name`, `active` e, em links, `url` e `refreshIntervalHours` |
| `DELETE /lists/:id` | Exclui a lista e os títulos que só existem nela |
| `POST /lists/:id/process` | Atualiza: busca o link de novo, ou recebe `{ "content", "fileName" }` |
| `GET /lists/:id/contents` | Conteúdos da lista. Filtros: `q`, `category`, `sort`, `page`, `limit` |
| `GET /lists/:id/imports` | Histórico de processamento da lista |

### Enviar uma lista

```http
POST /api/lists/upload

{ "name": "Minha lista", "fileName": "lista.m3u", "content": "#EXTM3U\n#EXTINF:-1 group-title=\"Notícias\",Canal Um\nhttps://exemplo.com/um.m3u8" }
```

`name` e `fileName` são opcionais. Resposta `202`, com `Location: /api/imports/<id>` (campos resumidos):

```json
{
  "success": true,
  "message": "Lista recebida; processamento iniciado",
  "data": {
    "list": { "id": "6dec1859-…", "name": "Minha lista", "origin": "upload", "status": "processing", "itemCount": 0 },
    "run": { "id": "df804856-…", "status": "pending", "progress": 0 }
  }
}
```

### Enviar um link

```http
POST /api/lists/link

{ "name": "Canais", "url": "https://exemplo.com/lista.m3u", "refreshIntervalHours": 24 }
```

`refreshIntervalHours`: `0` significa só manual; o mínimo é `REFRESH_MIN_HOURS`. A resposta tem o mesmo formato do envio direto. Link recusado:

```json
{ "success": false, "message": "Este endereço não é permitido. Use um link público da internet.", "error": { "code": "LINK_NAO_PERMITIDO", "requestId": "168410cb-…" } }
```

### Formatos aceitos

- **M3U / M3U8:** `#EXTINF` com `tvg-id`, `tvg-name`, `tvg-logo`, `group-title`, `tvg-type`, `tvg-language`, `tvg-country`, `tvg-description`, `year`, `cast`, `director`, `parental-rating`; também `#EXTGRP` e listas só com endereços.
- **JSON:** um array, ou um objeto com `items`, `contents`, `channels` ou `data`. Cada registro precisa de nome (`title`, `name` ou `nome`) e endereço (`url`, `src` ou `link`). Opcionais: `category`, `type`, `image`, `year`, `duration`, `synopsis`, `cast`, `director`, `age_rating`.

## Processamentos

| Método e rota | Descrição |
|---|---|
| `GET /imports` | Histórico da conta |
| `GET /imports/:id` | Andamento e resultado |

```json
{
  "success": true,
  "message": "Lista processada com sucesso",
  "data": {
    "id": "df804856-…", "listId": "6dec1859-…", "listName": "Minha lista", "origin": "upload", "trigger": "initial",
    "status": "success", "phase": null, "progress": 100, "format": "m3u",
    "total": 10, "processed": 6, "duplicated": 1, "rejected": 3, "stored": 6, "added": 6, "removed": 0, "unchanged": false,
    "issues": [{ "line": 16, "title": "Canal Sem Endereço", "reason": "Registro sem endereço" }],
    "error": null
  }
}
```

- `status`: `pending`, `running`, `success` ou `error`. Consulte a cada 1 a 3 segundos até terminar.
- `phase`: `baixando`, `lendo` ou `salvando`.
- `total` = `processed` + `duplicated` + `rejected`. `stored` é o total de itens na lista ao final.
- `unchanged`: a fonte informou que nada mudou.
- `issues` traz até 50 registros não aproveitados.
- Em falhas, `error.code` pode ser `FONTE_INDISPONIVEL`, `FALHA_CONEXAO`, `TEMPO_ESGOTADO`, `ACESSO_NEGADO`, `RESPOSTA_VAZIA`, `FORMATO_INCOMPATIVEL`, `FORMATO_INVALIDO`, `TRANSMISSAO_UNICA`, `LISTA_VAZIA`, `SEM_REGISTROS_VALIDOS`, `LISTA_GRANDE_DEMAIS`, `LINK_NAO_PERMITIDO`, `REDIRECIONAMENTOS_DEMAIS`, `INTERROMPIDO` ou `ERRO_INTERNO`.

## Conteúdos

| Método e rota | Descrição |
|---|---|
| `GET /home` | Fileiras da tela inicial |
| `GET /contents` | Pesquisa e filtros |
| `GET /contents/suggestions?q=` | Sugestões (mínimo de 2 caracteres) |
| `GET /contents/:id` | Detalhes, com o endereço do vídeo em `src` |
| `GET /contents/:id/similar` | Semelhantes |
| `GET /contents/:id/next` | Próximo a reproduzir, ou `null` |
| `GET /categories` | Categorias com contagem. `?type=canal` limita ao tipo |
| `GET /categories/:id` | Nome da categoria |

Parâmetros de `GET /contents`: `q`; `field` (`todos`, `titulo`, `ator`, `diretor`, `genero`, `ano`); `category`; `type` (`canal`, `filme`, `serie`, `curta`); `sort` (`recentes`, `az`, `ano`); `page`; `limit`.

`GET /api/contents?q=coelho`:

```json
{
  "success": true,
  "message": "OK",
  "data": [{
    "id": "c2cefc69-…", "title": "O Coelho Gigante (2008)", "type": "filme", "image": "http://img.exemplo.com/coelho.jpg",
    "year": 2008, "duration": 596, "rating": "L", "synopsis": null, "seriesTitle": null, "season": null, "episode": null,
    "genres": ["Filmes | Animação"], "cast": [], "director": [], "audio": [], "subtitles": [], "quality": [], "addedAt": "2026-12-22T02:03:21.637Z"
  }],
  "meta": { "total": 1, "page": 1, "limit": 40, "pages": 1 }
}
```

## Sistema

| Método e rota | Descrição |
|---|---|
| `GET /health` | Situação do servidor e do banco (público) |
| `GET /stats` | Totais de listas e de títulos por tipo |
| `GET /settings` | Configurações da conta |
| `PATCH /settings` | Altera `showDemoCatalog` e `defaultRefreshHours` |

```json
{ "success": true, "message": "OK", "data": {
  "lists": { "total": 1, "active": 1, "links": 0, "uploads": 1, "withError": 0, "lastProcessedAt": "2026-12-22T02:03:21.640Z" },
  "contents": { "total": 6, "channels": 2, "films": 2, "series": 2, "shorts": 0 } } }
```

## Conta

| Método e rota | Corpo |
|---|---|
| `POST /auth/register` | `{ "name", "email", "password" }` (senha: mínimo de 8 caracteres) |
| `POST /auth/login` | `{ "email", "password" }` |
| `POST /auth/logout` | |
| `GET /me` · `PATCH /me` | `{ "name", "email" }` |
| `PUT /me/password` | `{ "current", "next" }` |
| `GET /me/sessions` · `DELETE /me/sessions` | `DELETE` encerra as outras sessões |

`POST /auth/login` responde:

```json
{ "success": true, "message": "Sessão iniciada", "data": { "id": "89e0fdfe-…", "name": "Ana", "email": "ana@exemplo.com", "createdAt": "2026-12-22T02:01:54.087Z" } }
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

## Exemplo com curl

```bash
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"email":"ana@exemplo.com","password":"minha-senha"}' http://localhost:3333/api/auth/login

curl -b cookies.txt -H 'Content-Type: application/json' \
  -d '{"url":"https://exemplo.com/lista.m3u"}' http://localhost:3333/api/lists/link
```
