# Detalhes técnicos do TelaPlay+

Complemento do [README](../../README.md): decisões de arquitetura, segurança e limites conhecidos. Os endpoints estão em [API.md](API.md).

## Tecnologias

| Parte | Escolha | Motivo |
|---|---|---|
| Interface | React 18, React Router, Vite | já eram do projeto |
| API | Node.js + Express 5 | mesma linguagem do frontend; uma instalação só |
| Banco | SQLite (`better-sqlite3`) | dados em arquivo, transações e chaves estrangeiras, sem servidor para instalar |
| Validação e segurança | Zod, Helmet, express-rate-limit, ipaddr.js | |
| Vídeo HLS | hls.js | carregado só ao abrir um `.m3u8` |
| Logs | Pino | JSON, uma linha por evento |

O SQLite atende um servidor. Para vários servidores ao mesmo tempo, troque-o por PostgreSQL: o SQL está todo em `backend/src/repositories` e `database/migrations`.

## Arquitetura

```
frontend/                           backend/                                                              database/
 páginas → context/hooks            routes → middlewares → controllers → services → repositories  →  SQLite
         → services/api.js → HTTP →                                     │
                                                                        └ importPipeline (compartilhado)
 Lista enviada ─┐                                          ┌ interpreta (m3u | json)
                ├─ fila em segundo plano ─ importPipeline ─┤ padroniza e valida
 Link ─ busca ──┘                                          │ remove duplicados
        protegida                                          └ grava em lotes e retira o que saiu da fonte
```

- O envio responde na hora (HTTP 202) e o processamento segue em segundo plano. A interface consulta o andamento e se atualiza sozinha.
- **Duplicados:** a identidade de um título é o endereço dele. O mesmo endereço não entra duas vezes na conta, mesmo em listas diferentes.
- **Atualização:** os itens novos são gravados antes de os antigos saírem. Se a fonte falhar, a lista anterior continua no ar. Minha Lista e progresso são preservados enquanto o endereço do título não mudar.
- **Nada é inventado:** o que a lista não informa fica vazio. O tipo (canal, filme, série, curta) é deduzido do endereço, do grupo, da duração e de marcas como `S01E02`.
- **Classificação indicativa:** títulos sem classificação não aparecem em perfis infantis ou com limite de idade.

### Banco de dados

`users`, `sessions`, `user_settings`, `profiles`, `lists`, `contents`, `list_contents` (N:N), `categories`, `content_categories` (N:N), `import_runs` (histórico), `my_list`, `watch_progress`, `search_history`, `notifications`, `support_requests`.

O arquivo fica em `database/data/telaplay.db`. **Backup:** com o servidor parado, copie a pasta `database/data`. **Nova migration:** crie `database/migrations/002_nome.sql`; ela roda uma vez, no próximo início.

## Configuração

Todas as variáveis estão explicadas em [`.env.example`](../../.env.example). As mais usadas:

| Variável | Para quê |
|---|---|
| `NODE_ENV=production` | ao publicar; também desliga a conta de teste |
| `TEST_ACCOUNT` | liga (`true`) ou desliga (`false`) a conta de teste |
| `HOST=0.0.0.0` | aceitar acessos de outros aparelhos |
| `TRUST_PROXY=1` | quando há Nginx ou Cloudflare na frente (necessário para o cookie seguro e os limites por IP) |
| `LINK_ALLOWED_HOSTS` | aceitar links só de determinados domínios |
| `VITE_SUPPORT_EMAIL` | ativa o formulário de suporte; exige novo `npm run build` |

Ao publicar na internet, use HTTPS.

## Segurança

- Senhas com scrypt; sessão em cookie `HttpOnly` + `SameSite=Lax`; no banco fica só o hash do token. Trocar a senha encerra as outras sessões.
- Cada conta só acessa as próprias listas, títulos e perfis.
- SQL sempre com parâmetros. Entradas validadas, com limite de tamanho. Escrita aceita apenas da própria origem.
- **Links (SSRF):** só `http`/`https`; IPs privados, locais e reservados são recusados, inclusive por DNS e em redirecionamentos; a conexão usa o IP conferido; há limite de tempo, tamanho (já descompactado) e redirecionamentos.
- Os endereços dos links são exibidos sem a parte que costuma conter usuário e senha. O banco guarda o endereço completo, necessário para atualizar: proteja a pasta `database/data`.
- Erros internos vão para o log; o usuário recebe uma mensagem simples e um código de requisição.
- O sistema não contorna autenticação, bloqueios nem proteção de conteúdo. Cadastre apenas fontes que você pode usar.

## Limites conhecidos

- **Reprodução depende da fonte.** O navegador toca MP4, WebM e HLS (`.m3u8`). MKV, AVI e TS direto podem não tocar. A fonte de um canal HLS precisa permitir uso em sites (CORS), e páginas `https` não tocam vídeos `http`.
- **Catálogo de demonstração:** o Google fechou o acesso aos vídeos originais em 2026. Ele vem desligado; para usá-lo, hospede uma cópia e defina `DEMO_MEDIA_BASE`.
- **Quem usou o zip anterior** pode manter os dados: com o servidor parado, mova a pasta `data` para dentro de `database`.
- **Contas da Fase 1** existiam só no navegador e não são migradas. É preciso criar a conta de novo.
- Séries aparecem por episódio. Guia de programação (EPG), recuperação de senha por e-mail, downloads e pagamentos ainda não existem.
