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
| Vídeo MPEG-TS | mpegts.js | o navegador não toca TS sozinho; a biblioteca só troca a embalagem (TS para fMP4), sem recodificar |
| Logs | Pino | JSON, uma linha por evento |

O SQLite atende um servidor. Para vários servidores ao mesmo tempo, troque-o por PostgreSQL: o SQL está todo em `backend/src/repositories` e `database/migrations`.

## Arquitetura

```
frontend/                           backend/                                                              database/
 páginas → context/hooks            routes → middlewares → controllers → services → repositories  →  SQLite
         → services/api.js → HTTP →                                     │
                                                                        ├ importPipeline (fontes → catálogo)
                                                                        └ streamService (vídeo da fonte → cliente)
 Fonte única ── busca protegida ── fila ── importPipeline: interpreta (m3u | json), padroniza, remove duplicados,
                                           agrupa séries, grava só o que mudou e retira o que saiu da fonte
```

- **Uma fonte só.** O banco garante no máximo uma fonte ativa. O link vem de `CATALOG_SOURCE_URL` ou do painel. Trocar o link mantém o registro da fonte, e com ele a identidade dos títulos.
- **Um catálogo só.** As fontes pertencem ao usuário interno `system`, e todas as contas leem as mesmas. Minha Lista, progresso, buscas e notificações continuam por perfil.
- **Permissões.** `users.role` separa `client` de `admin`. Tudo em `/api/admin` exige administrador, e a permissão é conferida no servidor antes de ler o pedido; a tela só esconde o que não serve. `users.active = 0` tira o acesso na hora.
- **Séries.** Cada episódio aponta para a série (`contents.parent_seq`), criada a partir dos episódios da lista. Eles se juntam pelo nome, sem diferença de acento, caixa ou pontuação. São reconhecidos `S01E02`, `T01E02`, `Temporada 1 Episódio 2` e, só quando o endereço ou o grupo já indica série, `1x02` e `Episódio 2`. Ano e sinopse só passam para a série se forem iguais em todos os episódios; a classificação é a mais alta. As temporadas são a view `seasons`.
- **Sincronização incremental.** Cada título guarda um resumo (`fingerprint`) do registro da lista; se não mudou, só é marcado como visto. A gravação é em transações de 250 itens, uma importação por vez.
- **Sincronização automática.** Ao iniciar e a cada minuto, o servidor verifica se a fonte venceu e importa em segundo plano. O cliente percebe a mudança por `GET /catalog/version`, a cada 2 minutos ou ao voltar para a aba.
- **Fonte fora do ar.** Os itens novos são gravados antes de os antigos saírem, então uma falha não esvazia o catálogo. O sistema tenta de novo em 15, 30, 60... minutos, sem passar do intervalo da fonte, e avisa os administradores na primeira falha.
- **Duplicados:** a identidade de um título é o endereço dele, mesmo em fontes diferentes. Quando a fonte põe usuário e senha no endereço dos títulos (`get.php?username=...`), a credencial sai da identidade: trocar a senha da fonte não apaga Minha Lista nem progresso.
- **Título que sai da fonte** some do catálogo. Se alguém o guardou ou assistiu, ele fica escondido no banco e volta com Minha Lista e progresso se reaparecer.
- **Cache:** as consultas do catálogo ficam em memória e são descartadas quando ele muda. Medido no ambiente de desenvolvimento com 300 mil títulos (60 MB): primeira importação em 28 s, sincronização sem mudanças em 9 s, com o servidor parado por no máximo 0,3 s seguidos e até 1,5 GB de memória. Com 100 mil: 8 s, 3 s e 0,6 GB; as consultas ficaram abaixo de 200 ms na primeira vez e são imediatas depois.
- **Reprodução.** `GET /player/:id` informa o tipo (HLS, TS ou arquivo). Se a fonte cai, o player tenta de novo após 1, 2, 4, 8 e 15 segundos e volta de onde parou; se o formato não é suportado, avisa sem insistir. Ao sair de um canal, a conexão com a fonte é fechada na hora.
- **Nada é inventado:** o que a lista não informa fica vazio. O tipo (canal, filme, série, curta) é deduzido do endereço, do grupo, da duração e de marcas como `S01E02`.
- **Classificação indicativa:** títulos sem classificação não aparecem em perfis infantis ou com limite de idade.

### Banco de dados

`users`, `sessions`, `app_settings` (configurações do sistema), `profiles`, `lists` (fontes), `contents` (filmes, canais, curtas, séries e episódios), `seasons` (view), `list_contents` (N:N), `categories`, `content_categories` (N:N), `import_runs` (histórico), `my_list`, `watch_progress`, `search_history`, `notifications`, `support_requests`.

O arquivo fica em `database/data/telaplay.db`. **Backup:** com o servidor parado, copie a pasta `database/data`. **Nova migration:** crie `database/migrations/004_nome.sql`; ela roda uma vez, no próximo início. Antes de atualizar um banco com dados, o sistema guarda uma cópia ao lado, como `telaplay.db.antes-da-003`.

**Vindo da versão com listas por conta:** a migration 002 transforma as listas dos clientes em fontes **desativadas**, porque podem ter links particulares. O administrador escolhe qual usar. Listas, títulos e categorias repetidos viram um só; Minha Lista e progresso são mantidos.

**Vindo da versão com várias fontes:** a migration 003 deixa ativa a fonte de link com mais títulos e guarda as outras. A primeira sincronização depois dela agrupa os episódios em séries, sem perder o progresso.

## Configuração

Todas as variáveis estão explicadas em [`.env.example`](../../.env.example). As mais usadas:

| Variável | Para quê |
|---|---|
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | criam o administrador, ou promovem uma conta que já existe |
| `CATALOG_SOURCE_URL`, `SYNC_INTERVAL_HOURS` | a fonte única e o intervalo; têm prioridade sobre o painel |
| `CATALOG_STREAM_HOSTS` | só entram títulos transmitidos destes domínios; vazio aceita todos. Mudou e reiniciou: a lista é lida de novo |
| `NODE_ENV=production` | ao publicar; também desliga as contas de teste |
| `TEST_ACCOUNT` | liga (`true`) ou desliga (`false`) as contas de teste |
| `PLAYBACK_MODE` | `proxy` (padrão) esconde o endereço dos vídeos; `direct` economiza banda, mas o revela |
| `HOST=0.0.0.0` | aceitar acessos de outros aparelhos |
| `TRUST_PROXY=1` | quando há Nginx ou Cloudflare na frente (necessário para o cookie seguro e os limites por IP) |
| `LINK_ALLOWED_HOSTS` | aceitar listas só de determinados domínios |
| `VITE_SUPPORT_EMAIL` | ativa o formulário de suporte; exige novo `npm run build` |

Ao publicar na internet, use HTTPS.

## Segurança

- Senhas com scrypt; sessão em cookie `HttpOnly` + `SameSite=Lax`; no banco fica só o hash do token. Trocar a senha encerra as outras sessões.
- Cada conta só acessa os próprios perfis e a própria biblioteca. Fontes, importações e clientes, só o administrador.
- SQL sempre com parâmetros. Entradas validadas, com limite de tamanho. Escrita aceita apenas da própria origem.
- **Links (SSRF):** só `http`/`https`; IPs privados, locais e reservados são recusados, inclusive por DNS e em redirecionamentos; a conexão usa o IP conferido; há limite de tempo, tamanho (já descompactado) e redirecionamentos.
- **Endereços das fontes:** o do link nunca sai do servidor; nem o administrador o vê completo depois de salvar. Os de vídeo também não: o player recebe `/api/media/...`, o servidor busca na fonte e, em HLS, troca os endereços internos por códigos cifrados. Só com sessão válida.
- **O que não fica escondido:** capas hospedadas em sites de terceiros, sem parâmetros, são carregadas direto deles. O vídeo em si pode ser gravado por quem assiste. Com `PLAYBACK_MODE=direct`, o endereço do vídeo aparece.
- O banco guarda os endereços completos, sem cifrar, porque precisa deles para atualizar: proteja a pasta `database/data` e os backups.
- Erros internos vão para o log; o usuário recebe uma mensagem simples e um código de requisição.
- O sistema não contorna autenticação, bloqueios nem proteção de conteúdo. Cadastre apenas fontes que você pode usar.

## Limites conhecidos

- **Formatos.** O player toca MP4, WebM, HLS e MPEG-TS. O codec ainda depende do navegador: H.264 com AAC é o seguro; H.265, AC3 e MPEG-2 podem falhar. MKV e AVI costumam falhar. Não há conversão no servidor. iPhone e Safari não foram testados; lá, prefira HLS (`output=m3u8`).
- **Filme em MPEG-TS** toca, mas só dá para avançar até onde já carregou.
- **Agrupamento de séries** depende dos nomes da lista. Duas séries diferentes com o mesmo nome viram uma; a mesma série com nomes diferentes vira duas.
- **Banda e conexões.** No modo `proxy`, cada pessoa assistindo consome a banda do servidor, e a fonte vê todas as conexões saindo dele. Muitas fontes limitam conexões por conta: confira o limite da sua.
- **Catálogo de demonstração:** o Google fechou o acesso aos vídeos originais em 2026. Ele é uma fonte desligada; para usá-lo, ative-a, hospede uma cópia e defina `DEMO_MEDIA_BASE`.
- **Quem usou o zip anterior** pode manter os dados: com o servidor parado, mova a pasta `data` para dentro de `database`.
- **Contas da Fase 1** existiam só no navegador e não são migradas. É preciso criar a conta de novo.
- Guia de programação (EPG), recuperação de senha por e-mail, downloads e pagamentos ainda não existem.
