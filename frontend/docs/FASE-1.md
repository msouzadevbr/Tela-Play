> Relatório original da Fase 1 (só frontend), mantido como histórico. A situação atual está no [README](../../README.md).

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
