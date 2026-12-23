// Teste ponta a ponta: servidor real + frontend compilado + Chrome. Uso: npm run test:e2e
// Variáveis opcionais: CHROME_PATH (executável do navegador) e E2E_SHOTS (pasta para capturas de tela).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { chromium } from 'playwright-core';
import { source } from '../helpers.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../../..');
const PORT = 4100 + (process.pid % 800);
const APP = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'telaplay-e2e-'));
const shots = process.env.E2E_SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });

// --- Fonte externa simulada (lista, capas e vídeos). Tudo sintético. ---
const state = { version: 1, down: false, slow: 0, media: [], live: 0, open: 0, unstable: 0 };
const TS = [0, 1, 2].map((i) => fs.readFileSync(path.join(DIR, 'media', `seg${i}.ts`)));
const TYPES = { '.mp4': 'video/mp4', '.ts': 'video/mp2t', '.m3u8': 'application/vnd.apple.mpegurl', '.png': 'image/png' };
const src = await source(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  res.setHeader('access-control-allow-origin', '*');
  if (p.startsWith('/m/')) {
    state.media.push(req.url);
    // Canal MPEG-TS sem extensão no endereço. A primeira conexão do player cai no meio; as seguintes ficam abertas.
    if (p.endsWith('/901')) {
      res.writeHead(200, { 'content-type': 'video/mp2t' }); res.write(TS[0]); state.open++; res.on('close', () => { state.open--; });
      if (++state.live === 2) { setTimeout(() => res.destroy(), 1500); return undefined; } // a 1ª é a consulta do formato
      setTimeout(() => res.write(TS[1]), 300); setTimeout(() => res.write(TS[2]), 600);
      return undefined;
    }
    if (p.endsWith('/filme.ts')) { const b = Buffer.concat(TS); res.writeHead(200, { 'content-type': 'video/mp2t', 'content-length': b.length }); return res.end(b); }
    if (p.endsWith('/estranho.mkv')) { res.writeHead(200, { 'content-type': 'video/x-matroska' }); return res.end('isto não é um vídeo'); }
    if (p.endsWith('/instavel/video.mp4') && ++state.unstable <= 3) { res.statusCode = 503; return res.end(); }
    const f = path.join(DIR, 'media', path.basename(p));
    if (!fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
    const size = fs.statSync(f).size, r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    const a = r ? +r[1] : 0, b = r && r[2] ? Math.min(+r[2], size - 1) : size - 1;
    res.writeHead(r ? 206 : 200, { 'content-type': TYPES[path.extname(f)], 'accept-ranges': 'bytes', 'content-length': b - a + 1, ...(r ? { 'content-range': `bytes ${a}-${b}/${size}` } : {}) });
    return fs.createReadStream(f, { start: a, end: b }).pipe(res);
  }
  if (p === '/pagina') return res.end('<!doctype html><title>oi</title>');
  if (state.slow) await new Promise((r) => setTimeout(r, state.slow));
  if (state.down) { res.statusCode = 503; return res.end(); }
  res.end(p === '/get.php' ? list(state.version) : '');
});
const M = src.url('/m/ana/segredo'); // como em servidores de IPTV: usuário e senha no endereço de cada título
const ep = (name, q) => `#EXTINF:-1 tvg-logo="${M}/capa.png" group-title="Séries",${name}\n${M}/video.mp4?${q}\n`;
const film = (name, url, group = 'Filmes | Drama') => `#EXTINF:40 group-title="${group}",${name}\n${M}/${url}\n`;
const list = (v) => `#EXTM3U
#EXTINF:-1 tvg-id="teste.br" tvg-name="Canal Teste" tvg-logo="${M}/capa.png" group-title="Canais | Notícias",Canal Teste HD
${M}/canal.m3u8
#EXTINF:-1 group-title="Canais | Notícias",${v === 1 ? 'Canal Direto' : 'Canal Direto Plus'}
${M}/901
#EXTINF:40 tvg-logo="${M}/capa.png" group-title="Filmes | Aventura",Jornada na Serra (2019)
${M}/video.mp4?f=1
#EXTINF:40 tvg-logo="${M}/capa.png" group-title="Filmes | Infantil" parental-rating="L",Turma do Bosque (2021)
${M}/video.mp4?f=2
` + ep('Vila Nova S01E01 A Chegada', 's=1') + ep('Vila Nova S01E02', 's=2') + ep('Vila Nova S01E02 repetido', 's=2') + ep('Vila Nova S02E01', 's=3')
  + film('Filme Fora do Ar', 'nao-existe.mp4', 'Filmes | Aventura') + film('Filme Instável', 'instavel/video.mp4') + film('Filme Estranho', 'estranho.mkv') + film('Filme em TS', 'filme.ts')
  + (v === 1 ? film('Título Que Sai', 'video.mp4?sai') : film('Título Que Entra', 'video.mp4?entra'))
  + Array.from({ length: 60 }, (_, i) => film(`Coleção ${String(i + 1).padStart(2, '0')}`, `video.mp4?n=${i}`, 'Filmes | Coleção')).join('')
  + '#EXTINF:-1,Sem endereço\n';

// --- Aplicação ---
let app;
async function startApp(env = {}) {
  app = spawn(process.execPath, ['backend/src/server.js'], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, NODE_ENV: 'test', PORT: String(PORT), HOST: '127.0.0.1', LOG_LEVEL: 'error', DATABASE_FILE: path.join(tmp, 'e2e.db'), LINK_DEV_ALLOW_PRIVATE: src.host, REFRESH_COOLDOWN_SECONDS: '0', ADMIN_USERNAME: 'chefe', ADMIN_PASSWORD: 'senha-do-chefe', ...env } });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(APP + '/api/health')).ok) return; } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }
  throw new Error('o servidor não iniciou');
}
const stopApp = () => new Promise((r) => { app.once('exit', r); app.kill('SIGTERM'); });

const browser = await (async () => {
  const opts = { args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'] };
  if (process.env.CHROME_PATH) return chromium.launch({ ...opts, executablePath: process.env.CHROME_PATH });
  return chromium.launch({ ...opts, channel: 'chrome' });
})();

const problems = [], leaks = [];
let passed = 0, page;
async function step(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) {
    await page?.screenshot({ path: path.join(shots || tmp, 'falha.png') }).catch(() => {});
    console.log(`FALHA ${name}\n${e.stack}\nCaptura: ${path.join(shots || tmp, 'falha.png')}`);
    throw e;
  }
}
const shot = async (n) => { if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(shots, n + '.png') }); } };
const go = (h) => page.goto(`${APP}/#${h}`);
async function enter(login, password) {
  await page.goto(APP); await page.getByLabel('Usuário ou e-mail').fill(login); await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}
const noSideScroll = async (h) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${h}: rolagem lateral`);
const see = (t, opt) => page.getByText(t, opt).first().waitFor({ timeout: 8000 });
const gone = (t) => page.getByText(t).first().waitFor({ state: 'hidden', timeout: 8000 });
const card = (t) => page.locator('article.card', { hasText: t }).first();
const cards = (n) => page.waitForFunction((k) => document.querySelectorAll('article.card').length === k, n, { timeout: 8000 });
const row = (n) => page.locator('.my-lists > li', { hasText: n });
const cell = (scope, label) => scope.locator('.info-item', { hasText: label }).locator('dd').innerText();

async function newPage(viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'pt-BR' });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  p.on('pageerror', (e) => problems.push(`JS: ${e.stack || e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`); });
  p.on('dialog', (d) => d.accept());
  // Nada que chega ao navegador pode revelar a fonte.
  p.on('request', (r) => { if (r.url().includes(src.host)) leaks.push(`pedido direto: ${r.url()}`); });
  p.on('response', async (r) => {
    if (!r.url().includes('/api/') || !/json|mpegurl/.test(r.headers()['content-type'] || '')) return;
    const t = await r.text().catch(() => '');
    if (t.includes('segredo') || (p.isClient && t.includes(src.host))) leaks.push(`resposta: ${r.url()}`);
  });
  return p;
}

try {
  await startApp();
  const desk = { width: 1440, height: 900 };
  const boss = page = await newPage(desk);
  let client;

  await step('entrada: só usuário e senha, sem cadastro aberto', async () => {
    await page.goto(APP); await page.getByRole('heading', { name: 'Entrar' }).waitFor(); await page.waitForTimeout(300);
    assert.equal(await page.getByRole('link', { name: 'Criar conta' }).count(), 0); await shot('01-entrada');
    await page.goto(`${APP}/#/cadastro`); await page.getByRole('heading', { name: 'Entrar' }).waitFor();
    await enter('chefe', 'errada-123'); await see('Usuário ou senha incorretos.');
  });

  await step('administrador: entra e cria a conta do cliente', async () => {
    await enter('chefe', 'senha-do-chefe'); await page.getByRole('button', { name: 'Admin' }).click();
    await see('O catálogo ainda está vazio'); await page.getByRole('link', { name: 'Configurar a fonte' }).click(); await see('Fonte do catálogo');
    await page.getByRole('link', { name: 'Clientes' }).click(); await page.getByRole('button', { name: 'Nova conta' }).click();
    const m = page.locator('.modal');
    await m.getByLabel('Nome').fill('Ana Souza'); await m.getByLabel('Usuário').fill('Ana.Souza'); await m.getByLabel(/^Senha/).fill('senha-forte'); await m.getByRole('button', { name: 'Salvar' }).click();
    await see('Conta criada'); await row('Ana Souza').waitFor(); await shot('02-admin-clientes');
  });

  await step('cliente: catálogo vazio, sem nenhuma opção de lista', async () => {
    client = page = await newPage(desk); page.isClient = true;
    await enter('ana.souza', 'senha-forte'); await page.getByRole('button', { name: 'Ana' }).click();
    await see('O catálogo ainda está vazio'); await see('Você não precisa fazer nada');
    await page.getByRole('button', { name: 'Menu do perfil' }).click();
    assert.equal(await page.getByRole('menuitem', { name: /listas|Administração/ }).count(), 0);
    assert.equal(await page.locator('.sidebar').getByRole('link', { name: 'Administração' }).count(), 0);
    for (const h of ['/admin', '/admin/clientes', '/listas']) { await go(h); await see('Página não encontrada'); }
    await go('/configuracoes'); await see('Sessões'); assert.equal(await page.getByText(/M3U|Gerenciar listas/).count(), 0);
    await go('/');
  });

  await step('administrador: define a fonte única, com teste do link, erros tratados e resultado', async () => {
    page = boss; await go('/admin');
    const url = page.getByLabel('Link da fonte'), send = page.getByRole('button', { name: 'Salvar e importar' }), test = page.getByRole('button', { name: 'Testar link' });
    await url.fill('http://192.168.0.10/lista.m3u'); await send.click(); await see('Este endereço não é permitido');
    await url.fill(src.url('/pagina')); await test.click(); await see('contém uma página da web');
    await url.fill(src.url('/m/canal.m3u8')); await test.click(); await see('é uma transmissão de vídeo (HLS), não uma lista');
    await url.fill(src.url('/get.php?username=ana&password=segredo&type=m3u_plus&output=ts')); await test.click(); await see('A fonte respondeu com uma lista válida');
    state.slow = 1200; await page.getByLabel('Nome (opcional)').fill('Principal'); await page.getByLabel('Sincronização automática').selectOption('1'); await send.dblclick();
    await see('Baixando a lista'); const result = page.locator('.import--success', { hasText: 'Principal' }); await result.waitFor({ timeout: 10000 }); state.slow = 0;
    assert.deepEqual(await Promise.all(['Encontrados', 'Novos', 'Atualizados', 'Removidos', 'Duplicados', 'Inválidos', 'No catálogo'].map((l) => cell(result, l))), ['74', '72', '0', '0', '1', '1', '72']);
    await result.getByRole('button', { name: /registros não aproveitados/ }).click(); await see('Registro sem endereço');
    const total = page.getByLabel('Resumo do catálogo');
    await page.waitForFunction(() => document.querySelector('[aria-label="Resumo do catálogo"] dd').textContent !== '0');
    assert.deepEqual(await Promise.all(['Filmes', 'Séries', 'Episódios', 'Canais'].map((l) => cell(total, l))), ['67', '1', '3', '2']);
    await page.getByRole('button', { name: 'Verificar disponibilidade' }).click(); await see('A fonte respondeu com uma lista válida'); await shot('03-admin-fonte');
  });

  await step('cliente: o catálogo aparece sozinho, sem recarregar a página', async () => {
    page = client; await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // voltar para a aba
    await card('Jornada na Serra').waitFor(); await see('Séries'); await shot('04-cliente-inicio');
    await page.locator('.sidebar').getByRole('link', { name: 'Ao Vivo' }).click(); await page.getByRole('heading', { name: 'Ao Vivo', level: 1 }).waitFor(); await card('Canal Teste HD').waitFor(); await cards(2);
    await page.locator('.sidebar').getByRole('link', { name: 'Séries' }).click(); await page.getByRole('heading', { name: 'Séries', level: 1 }).waitFor(); await card('Vila Nova').waitFor(); await cards(1); await see('2 temporadas · 3 episódios');
    await go('/categorias'); await page.locator('.cat-chip', { hasText: 'Filmes | Aventura' }).click(); await card('Filme Fora do Ar').waitFor(); await cards(2);
    await page.locator('.topbar input').fill('jornada'); await page.keyboard.press('Enter'); await see('1 resultado'); await card('Jornada na Serra').waitFor();
    await page.getByRole('radio', { name: 'Ano' }).click(); await see('Nenhum resultado encontrado');
    await page.locator('.search-hero input').fill('2021'); await card('Turma do Bosque').waitFor();
    await page.waitForFunction(() => { const i = document.querySelector('article.card img'); return i?.complete && i.naturalWidth > 0; }); // capa pelo servidor
  });

  await step('cliente: detalhes, Minha Lista e notificação', async () => {
    await card('Turma do Bosque').click(); await page.getByRole('button', { name: 'Minha Lista' }).click(); await see('Na Minha Lista');
    await go('/minha-lista'); await see('Salvos (1)');
    await page.getByRole('button', { name: /Notificações/ }).click(); await see('Adicionado à Minha Lista');
    await page.getByRole('button', { name: 'Marcar todas como lidas' }).click(); await page.locator('.notes li.is-unread').first().waitFor({ state: 'detached' });
  });

  await step('cliente: vídeo MP4, progresso gravado e retomada', async () => {
    await go('/buscar?q=jornada'); await card('Jornada na Serra').click(); await page.getByRole('button', { name: 'Assistir', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1.5, null, { timeout: 10000 });
    let puts = 0; page.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/progress/')) puts++; });
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('video').currentTime > 21); await shot('05-cliente-player'); await page.waitForTimeout(1500);
    assert.ok(puts <= 2, `gravações demais de progresso: ${puts}`);
    await page.getByRole('button', { name: 'Voltar', exact: true }).click(); await see('Continuar de 0:2');
    await go('/'); await see('Continuar assistindo'); await see('Porque você assistiu'); await page.reload(); await see('Continuar assistindo');
    await page.locator('.card--continue').first().click(); await page.waitForFunction(() => document.querySelector('video')?.currentTime > 20, null, { timeout: 10000 });
  });

  await step('cliente: série com temporadas, episódios, progresso e próximo episódio', async () => {
    await go('/categoria/series'); await card('Vila Nova').click(); await page.getByRole('button', { name: 'Assistir T1:E1' }).waitFor();
    await see('1. A Chegada'); await see('2. Episódio 2'); await shot('06-cliente-serie');
    await page.getByRole('button', { name: 'Minha Lista' }).click(); await see('Na Minha Lista');
    await page.getByLabel('Temporada').selectOption('2'); await see('1. Episódio 1'); await page.getByLabel('Temporada').selectOption('1');
    await page.getByRole('link', { name: /2\. Episódio 2/ }).click(); await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1, null, { timeout: 10000 });
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight'); // até o fim (40 s)
    await see('A seguir'); await see('Vila Nova S02E01'); await page.getByRole('button', { name: /^Assistir/ }).click();
    await page.waitForFunction(() => { const v = document.querySelector('video'); return v?.currentTime > 6 && v.currentTime < 20; }, null, { timeout: 15000 });
    await page.keyboard.press('Escape'); await page.getByRole('button', { name: /Continuar T2:E1 de/ }).waitFor();
    assert.equal(await page.getByLabel('Temporada').inputValue(), '2'); // abre na temporada em andamento
    await page.getByLabel('Temporada').selectOption('1'); await see('Assistido');
    await go('/'); await page.locator('.card--continue', { hasText: 'Vila Nova S02E01' }).waitFor(); assert.equal(await page.locator('.card--continue', { hasText: 'Vila Nova' }).count(), 1);
    await go('/minha-lista'); await card('Vila Nova').click(); await page.waitForURL(/titulo/); const link = page.url().replace('/titulo/', '/assistir/');
    await page.goto(link); await page.getByRole('button', { name: /Continuar T2:E1/ }).waitFor(); // endereço de série no player volta para a série
    await go('/buscar?q=chegada'); await card('Vila Nova').waitFor(); // busca pelo nome do episódio
  });

  await step('cliente: MPEG-TS ao vivo, com queda da conexão e reconexão, e filme em TS', async () => {
    await go('/ao-vivo'); await card('Canal Direto').hover(); await page.getByRole('button', { name: 'Assistir Canal Direto' }).click();
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.5, null, { timeout: 15000 });
    await see('Reconectando… tentativa 1 de 5'); await shot('07-cliente-reconectando');
    await page.waitForFunction(() => { const v = document.querySelector('video'); return v.currentTime > 5 && !v.paused; }, null, { timeout: 20000 });
    assert.equal(await page.getByText('Reconectando').count(), 0); assert.equal(state.live, 3);
    await page.keyboard.press('Escape');
    for (let i = 0; i < 20 && state.open; i++) await page.waitForTimeout(100);
    assert.equal(state.open, 0); // sair do canal fecha a conexão com a fonte
    await go('/buscar?q=filme em ts'); await card('Filme em TS').hover(); await page.getByRole('button', { name: 'Assistir Filme em TS' }).click();
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 2, null, { timeout: 15000 }); console.log('     TS gravado: duração', await page.evaluate(() => document.querySelector('video').duration));
    await page.keyboard.press('Escape');
  });

  await step('cliente: fonte instável volta sozinha; formato sem suporte é explicado', async () => {
    await go('/buscar?q=instável'); await card('Filme Instável').hover(); await page.getByRole('button', { name: 'Assistir Filme Instável' }).click();
    await see(/Reconectando/); await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1, null, { timeout: 20000 });
    await go('/buscar?q=estranho'); await card('Filme Estranho').hover(); await page.getByRole('button', { name: 'Assistir Filme Estranho' }).click(); await see('Formato não suportado'); await see('Arquivo MKV');
  });

  await step('cliente: canal HLS e título fora do ar', async () => {
    await go('/ao-vivo'); await card('Canal Teste HD').hover(); await page.getByRole('button', { name: 'Assistir Canal Teste HD' }).click();
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1, null, { timeout: 15000 }); await page.mouse.move(300, 300); await page.locator('.player__controls .badge--live').waitFor();
    await go('/buscar?q=fora do ar'); await card('Filme Fora do Ar').hover(); await page.getByRole('button', { name: 'Assistir Filme Fora do Ar' }).click(); await see(/Reconectando… tentativa 2/);
    await page.getByRole('heading', { name: 'Título fora do ar' }).waitFor({ timeout: 45000 }); await shot('08-cliente-fora-do-ar'); await page.getByRole('button', { name: 'Tentar novamente' }).click(); await see(/Reconectando… tentativa 1/); await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    assert.ok(state.media.some((u) => u.includes('.ts')) && state.media.some((u) => u.includes('.mp4'))); // quem buscou foi o servidor
  });

  await step('administrador: sincronização incremental e fonte fora do ar', async () => {
    page = boss; await go('/admin'); state.version = 2; const sync = page.getByRole('button', { name: 'Sincronizar agora' });
    await sync.click(); const ok = page.locator('.import--success', { hasText: 'Principal' }); await ok.getByText('Atualizados').waitFor();
    await page.waitForFunction(() => document.querySelector('.import--success .info-item:nth-child(3) dd')?.textContent === '1');
    assert.deepEqual(await Promise.all(['Novos', 'Atualizados', 'Removidos', 'No catálogo'].map((l) => cell(ok, l))), ['1', '1', '1', '72']);
    state.down = true; await sync.click(); await see('A fonte respondeu com erro (HTTP 503)'); await see('O catálogo anterior continua no ar');
    await page.getByRole('button', { name: 'Verificar disponibilidade' }).click(); await page.locator('.notice', { hasText: 'HTTP 503' }).waitFor(); await shot('09-admin-fonte-fora-do-ar');
    page = client; await go('/buscar?q=título que'); await card('Título Que Entra').waitFor(); await cards(1); // catálogo anterior mantido
    await go('/categoria/filmes'); await see('40 de 67'); await page.getByRole('button', { name: 'Carregar mais' }).click(); await cards(67);
  });

  await step('sincronização automática recupera a fonte sem ninguém pedir', async () => {
    state.down = false; state.version = 1; await stopApp();
    const db = new Database(path.join(tmp, 'e2e.db')); db.prepare("UPDATE lists SET next_refresh_at = '2020-01-01' WHERE name = 'Principal'").run(); db.close();
    await startApp(); page = boss;
    await go('/admin/importacoes'); await page.waitForTimeout(500); await page.reload();
    await see('Principal · Sincronização automática'); await see('Concluído'); await shot('10-admin-importacoes');
    page = client; await go('/buscar?q=título que'); await card('Título Que Sai').waitFor();
  });

  await step('administrador: conteúdos da fonte, trocar link, intervalo e fonte guardada', async () => {
    page = boss; await go('/admin'); await page.getByRole('link', { name: 'Ver conteúdos' }).first().click(); await see('Histórico de importações'); await shot('11-admin-conteudos');
    await page.getByLabel('Pesquisar nesta fonte').fill('coleção 07'); await cards(1);
    await go('/admin'); await page.getByLabel('Sincronização automática').selectOption('6'); await see('Intervalo salvo');
    // Senha nova no mesmo servidor: os títulos continuam os mesmos, e a Minha Lista do cliente também.
    await page.getByRole('button', { name: 'Trocar link da fonte' }).click(); await page.getByLabel('Novo link da fonte').fill(src.url('/get.php?username=ana&password=segredo&type=m3u_plus&output=m3u8')); await page.getByRole('button', { name: 'Trocar e importar' }).click(); await see('processada: 72 itens');
    page = client; await go('/minha-lista'); await see('Salvos (2)');
    page = boss; await row('Catálogo de demonstração').getByRole('checkbox').click(); await see('Fonte em uso'); await row('Principal').waitFor();
    page = client; await go('/buscar?q=coleção'); await see('Nenhum resultado encontrado');
    page = boss; await row('Principal').getByRole('checkbox').click(); await page.getByRole('button', { name: 'Sincronizar agora' }).waitFor();
    page = client; await go('/buscar?q=coleção 01'); await card('Coleção 01').waitFor();
  });

  await step('fonte definida no .env: o painel mostra e não deixa trocar', async () => {
    await stopApp(); await startApp({ CATALOG_SOURCE_URL: src.url('/get.php?username=ana&password=segredo&type=m3u_plus&output=ts'), SYNC_INTERVAL_HOURS: '12' });
    page = boss; await go('/admin/clientes'); await go('/admin'); await see('definida em CATALOG_SOURCE_URL'); await see('definida no .env'); await shot('12-admin-env');
    assert.equal(await page.getByRole('button', { name: 'Trocar link da fonte' }).count(), 0);
    await stopApp(); await startApp();
  });

  await step('servidor fora do ar é tratado e os dados persistem', async () => {
    page = client; await go('/'); await card('Jornada na Serra').waitFor();
    await stopApp(); await page.locator('.sidebar').getByRole('link', { name: 'Filmes' }).click(); await see('Não foi possível falar com o servidor');
    await startApp(); await page.getByRole('button', { name: 'Tentar novamente' }).click(); await card('Jornada na Serra').waitFor(); await go('/minha-lista'); await see('Salvos (2)');
  });

  await step('perfil infantil só vê conteúdo Livre', async () => {
    await go('/buscar?q=jornada'); await card('Jornada').click(); await page.waitForURL(/titulo/); const link = new URL(page.url()).hash.slice(1);
    await go('/perfis'); await page.getByRole('button', { name: 'Adicionar perfil' }).click(); await page.locator('.modal').getByLabel('Nome').fill('Bia'); await page.locator('.modal .switch').first().click(); await page.getByRole('button', { name: 'Salvar' }).click();
    await page.getByRole('button', { name: /Bia/ }).click(); await card('Turma do Bosque').waitFor(); assert.equal(await page.getByText('Jornada na Serra').count(), 0);
    await go(link); await see('Título indisponível neste perfil');
  });

  await step('cliente: dados da conta, senha, sair e entrar', async () => {
    await go('/configuracoes'); await page.getByLabel('Nome').fill('Ana Lima'); await page.getByRole('button', { name: 'Salvar dados' }).click(); await see('Dados da conta atualizados');
    await page.getByLabel('Senha atual').fill('senha-forte'); await page.getByLabel('Nova senha').fill('outra-senha'); await page.getByRole('button', { name: 'Salvar nova senha' }).click(); await see('Senha alterada');
    await page.getByRole('button', { name: 'Sair da conta' }).click(); await page.getByRole('heading', { name: 'Entrar' }).waitFor(); await enter('ana.souza', 'outra-senha'); await see('Quem está assistindo?');
  });

  await step('celular: cliente e administrador, sem rolagem lateral', async () => {
    const small = { width: 390, height: 844 };
    page = await newPage(small); page.isClient = true; await enter('ana.souza', 'outra-senha'); await page.getByRole('button', { name: /Ana/ }).first().click();
    for (const [h, t] of [['/', 'Adicionados recentemente'], ['/categoria/series', 'Vila Nova'], ['/ao-vivo', 'Canal Teste HD'], ['/categorias', 'Categorias'], ['/configuracoes', 'Sessões']]) { await go(h); await see(t); await page.waitForTimeout(300); await noSideScroll(h); if (h === '/') await shot('13-celular-inicio'); }
    await go('/categoria/series'); await card('Vila Nova').click(); await see('1. A Chegada').catch(() => see('1. Episódio 1')); await page.waitForTimeout(300); await noSideScroll('série'); await shot('14-celular-serie');
    await page.context().close();
    page = await newPage(small); await enter('chefe', 'senha-do-chefe'); await page.getByRole('button', { name: 'Admin' }).click();
    for (const [h, t] of [['/admin', 'Sincronizar agora'], ['/admin/importacoes', 'Principal'], ['/admin/clientes', 'Ana Lima'], ['/admin/configuracoes', 'Permitir cadastro aberto']]) { await go(h); await see(t); await page.waitForTimeout(300); await noSideScroll(h); if (h === '/admin') await shot('15-celular-admin'); }
    await page.context().close();
  });

  await step('cadastro aberto liga e desliga; bloqueio desconecta o cliente', async () => {
    page = boss; await go('/admin/configuracoes'); await page.getByRole('checkbox').click(); await see('Configurações salvas'); await shot('16-admin-configuracoes');
    page = await newPage(desk); page.isClient = true; await page.goto(APP); await page.getByRole('link', { name: 'Criar conta' }).click();
    for (const [l, v] of [['Nome', 'Leo'], ['Usuário', 'leo'], ['E-mail', 'leo@teste.com'], ['Senha (mín. 8 caracteres)', 'senha-forte'], ['Confirmar senha', 'senha-forte']]) await page.getByLabel(l).first().fill(v);
    await page.getByRole('button', { name: 'Criar conta' }).click(); await page.getByRole('button', { name: 'Leo' }).click(); await card('Jornada na Serra').waitFor();
    const leo = page; page = boss; await page.getByRole('checkbox').click(); await go('/admin/clientes'); await row('Leo').getByRole('checkbox').click(); await see('Acesso bloqueado');
    page = leo; await page.locator('.sidebar').getByRole('link', { name: 'Filmes' }).click(); await see('Sua sessão expirou').catch(() => {}); await enter('leo', 'senha-forte'); await see('Esta conta está sem acesso');
    await page.context().close();
  });

  await step('conta de teste do README entra direto e já vê o catálogo', async () => {
    page = await newPage(desk); page.isClient = true; await enter('teste', 'TelaPlay@2026');
    await page.getByRole('button', { name: 'Infantil' }).waitFor(); await page.getByRole('button', { name: 'Teste' }).click(); await card('Jornada na Serra').waitFor();
    await page.context().close();
  });

  await step('nenhum endereço ou credencial de fonte chegou ao navegador', async () => assert.deepEqual(leaks, []));
  await step('nenhum erro de JavaScript', async () => assert.deepEqual(problems, []));
  console.log(`\n${passed} etapas aprovadas.`);
} catch { console.log('\nProblemas no navegador:', problems, leaks); process.exitCode = 1; } finally {
  await browser.close(); if (app.exitCode === null) await stopApp(); await src.close();
}
