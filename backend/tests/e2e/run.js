// Teste ponta a ponta: servidor real + frontend compilado + Chrome. Uso: npm run test:e2e
// Variáveis opcionais: CHROME_PATH (executável do navegador) e E2E_SHOTS (pasta para capturas de tela).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { source } from '../helpers.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../../..');
const PORT = 4100 + (process.pid % 800);
const APP = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'telaplay-e2e-'));
const shots = process.env.E2E_SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });

// --- Fonte externa simulada (listas, capas e vídeos) ---
const state = { version: 1, down: false, hits: 0, slow: 0 };
const TYPES = { '.mp4': 'video/mp4', '.ts': 'video/mp2t', '.m3u8': 'application/vnd.apple.mpegurl', '.png': 'image/png' };
const src = await source(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  res.setHeader('access-control-allow-origin', '*');
  if (p.startsWith('/m/')) {
    const f = path.join(DIR, 'media', path.basename(p));
    if (!fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
    const size = fs.statSync(f).size, r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    const a = r ? +r[1] : 0, b = r && r[2] ? Math.min(+r[2], size - 1) : size - 1;
    res.writeHead(r ? 206 : 200, { 'content-type': TYPES[path.extname(f)], 'accept-ranges': 'bytes', 'content-length': b - a + 1, ...(r ? { 'content-range': `bytes ${a}-${b}/${size}` } : {}) });
    return fs.createReadStream(f, { start: a, end: b }).pipe(res);
  }
  if (p === '/pagina') return res.end('<!doctype html><title>oi</title>');
  state.hits++;
  if (state.slow) await new Promise((r) => setTimeout(r, state.slow));
  if (state.down) { res.statusCode = 503; return res.end(); }
  res.end(linkList(state.version));
});
const M = src.url('/m');
const fileList = `#EXTM3U
#EXTINF:-1 tvg-logo="${M}/capa.png" group-title="Canais | Notícias",Canal Teste HD
${M}/canal.m3u8
#EXTINF:40 tvg-logo="${M}/capa.png" group-title="Filmes | Aventura",Jornada na Serra (2019)
${M}/video.mp4?f=1
#EXTINF:40 tvg-logo="${M}/capa.png" group-title="Filmes | Infantil" parental-rating="L",Turma do Bosque (2021)
${M}/video.mp4?f=2
#EXTINF:-1 group-title="Séries",Vila Nova S01E01
${M}/video.mp4?s=1
#EXTINF:-1 group-title="Séries",Vila Nova S01E02
${M}/video.mp4?s=2
#EXTINF:-1 group-title="Séries",Vila Nova S01E02 repetido
${M}/video.mp4?s=2
#EXTINF:-1 group-title="Filmes | Aventura",Filme Fora do Ar
${M}/nao-existe.mp4
#EXTINF:-1,Sem endereço
`;
const linkList = (v) => `#EXTM3U\n#EXTINF:-1 group-title="Canais | Esportes",${v === 1 ? 'Esporte Total' : 'Esporte Total Plus'}\n${M}/canal.m3u8?c=2\n` +
  (v === 1 ? `#EXTINF:40 group-title="Filmes | Drama",Título Que Sai\n${M}/video.mp4?sai\n` : `#EXTINF:40 group-title="Filmes | Drama",Título Que Entra\n${M}/video.mp4?entra\n`) +
  Array.from({ length: 60 }, (_, i) => `#EXTINF:40 group-title="Filmes | Coleção",Coleção ${String(i + 1).padStart(2, '0')}\n${M}/video.mp4?n=${i}\n`).join('');

// --- Aplicação ---
let app;
async function startApp() {
  app = spawn(process.execPath, ['backend/src/server.js'], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, NODE_ENV: 'test', PORT: String(PORT), HOST: '127.0.0.1', LOG_LEVEL: 'error', DATABASE_FILE: path.join(tmp, 'e2e.db'), LINK_DEV_ALLOW_PRIVATE: src.host, REFRESH_COOLDOWN_SECONDS: '0' } });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(APP + '/api/health')).ok) return; } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 100)); }
  throw new Error('o servidor não iniciou');
}
const stopApp = () => new Promise((r) => { app.once('exit', r); app.kill('SIGTERM'); });

const browser = await (async () => {
  const opts = { args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'] };
  if (process.env.CHROME_PATH) return chromium.launch({ ...opts, executablePath: process.env.CHROME_PATH });
  return chromium.launch({ ...opts, channel: 'chrome' });
})();

const problems = [];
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
const see = (t, opt) => page.getByText(t, opt).first().waitFor({ timeout: 8000 });
const gone = (t) => page.getByText(t).first().waitFor({ state: 'hidden', timeout: 8000 });
const card = (t) => page.locator('article.card', { hasText: t }).first();
const cards = (n) => page.waitForFunction((k) => document.querySelectorAll('article.card').length === k, n, { timeout: 8000 });
const row = (n) => page.locator('.my-lists > li', { hasText: n });
const cell = (scope, label) => scope.locator('.info-item', { hasText: label }).locator('dd').innerText();

async function newPage(viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'pt-BR' });
  const p = await ctx.newPage();
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  p.on('pageerror', (e) => problems.push(`JS: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`); });
  p.on('dialog', (d) => d.accept());
  return p;
}

try {
  await startApp();
  page = await newPage({ width: 1440, height: 900 });

  await step('cadastro, perfil e catálogo vazio', async () => {
    await page.goto(APP);
    await page.getByRole('link', { name: 'Criar conta' }).click();
    await page.getByLabel('Nome').fill('Ana Souza');
    await page.getByLabel('E-mail').fill('ana@teste.com');
    await page.getByLabel('Senha (mín. 8 caracteres)').fill('senha-forte');
    await page.getByLabel('Confirmar senha').fill('senha-forte');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.getByRole('button', { name: 'Ana' }).click();
    await see('Seu catálogo está vazio'); await shot('01-inicio-vazio');
    await page.getByRole('link', { name: 'Adicionar lista ou link' }).click();
    await see('Nenhuma lista cadastrada');
  });

  await step('fluxo 1: lista enviada pela interface', async () => {
    await page.getByRole('button', { name: 'Enviar e processar' }).click();
    await see('Escolha um arquivo ou cole o conteúdo da lista.');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'errado.m3u', mimeType: 'text/plain', buffer: Buffer.from('<html>oi</html>') });
    await page.getByRole('button', { name: 'Enviar e processar' }).click();
    await see('contém uma página da web');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'canais.m3u', mimeType: 'audio/x-mpegurl', buffer: Buffer.from(fileList) });
    await page.getByRole('button', { name: 'Enviar e processar' }).dblclick();
    const result = page.locator('.import--success'); await result.waitFor({ timeout: 10000 });
    assert.deepEqual(await Promise.all(['Encontrados', 'Processados', 'Duplicados', 'Inválidos', 'Armazenados'].map((l) => cell(result, l))), ['8', '6', '1', '1', '6']);
    await result.getByRole('button', { name: /registros não aproveitados/ }).click();
    await see('Registro sem endereço');
    assert.equal(await page.locator('.my-lists > li').count(), 1); // clique duplo não duplicou
    await shot('02-lista-enviada');
  });

  await step('conteúdos reais no início, ao vivo, categorias e pesquisa', async () => {
    await page.getByRole('link', { name: 'Ir para o início' }).click();
    await card('Jornada na Serra').waitFor(); await see('Séries'); await shot('03-inicio');
    await page.locator('.sidebar').getByRole('link', { name: 'Ao Vivo' }).click(); await page.getByRole('heading', { name: 'Ao Vivo', level: 1 }).waitFor();
    await card('Canal Teste HD').waitFor(); await cards(1);
    await page.locator('.sidebar').getByRole('link', { name: 'Séries' }).click(); await page.getByRole('heading', { name: 'Séries', level: 1 }).waitFor();
    await card('Vila Nova S01E02').waitFor(); await cards(2);
    await go('/categorias'); await page.locator('.cat-chip', { hasText: 'Filmes | Aventura' }).click();
    await card('Filme Fora do Ar').waitFor(); await cards(2);
    await page.locator('.topbar input').fill('jornada'); await page.keyboard.press('Enter');
    await see('1 resultado'); await card('Jornada na Serra').waitFor();
    await page.getByRole('radio', { name: 'Ano' }).click(); await see('Nenhum resultado encontrado');
    await page.locator('.search-hero input').fill('2021'); await card('Turma do Bosque').waitFor(); await shot('04-busca');
  });

  await step('detalhes, Minha Lista e notificação', async () => {
    await card('Turma do Bosque').click();
    await see('Livre'); await see('Conteúdos semelhantes').catch(() => {});
    await page.getByRole('button', { name: 'Minha Lista' }).click(); await see('Na Minha Lista'); await shot('05-detalhes');
    await go('/minha-lista'); await see('Salvos (1)');
    await page.getByRole('button', { name: /Notificações/ }).click(); await see('Adicionado à Minha Lista');
    await page.getByRole('button', { name: 'Marcar todas como lidas' }).click();
    await page.locator('.notes li.is-unread').first().waitFor({ state: 'detached' });
  });

  await step('player: vídeo MP4, progresso gravado e retomada', async () => {
    await go('/buscar?q=jornada'); await card('Jornada na Serra').click();
    await page.getByRole('button', { name: 'Assistir', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1.5, null, { timeout: 10000 });
    let puts = 0; page.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/progress/')) puts++; });
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('video').currentTime > 21);
    await shot('06-player'); await page.waitForTimeout(1500);
    assert.ok(puts <= 2, `gravações demais de progresso: ${puts}`);
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await see('Continuar de 0:2'); await go('/'); await see('Continuar assistindo'); await see('Porque você assistiu');
    await page.reload(); await see('Continuar assistindo');
    await page.locator('.card--continue').first().click();
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 20, null, { timeout: 10000 });
  });

  await step('player: canal HLS e endereço fora do ar', async () => {
    await go('/ao-vivo'); await card('Canal Teste HD').hover(); await page.getByRole('button', { name: 'Assistir Canal Teste HD' }).click();
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1, null, { timeout: 15000 });
    await page.mouse.move(300, 300); await page.locator('.player__controls .badge--live').waitFor(); await shot('07-canal');
    await go('/buscar?q=fora do ar'); await card('Filme Fora do Ar').hover(); await page.getByRole('button', { name: 'Assistir Filme Fora do Ar' }).click();
    await see('Não foi possível reproduzir este vídeo');
    await page.getByRole('button', { name: 'Tentar novamente' }).click(); await see('Não foi possível reproduzir este vídeo');
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  });

  await step('fluxo 2: link informado pela interface', async () => {
    await page.getByRole('button', { name: 'Menu do perfil' }).click(); await page.getByRole('menuitem', { name: 'Minhas listas' }).click();
    await page.getByRole('tab', { name: 'Usar link' }).click();
    const url = page.getByLabel('Link da lista'), send = page.getByRole('button', { name: 'Buscar e processar' });
    await url.fill('http://192.168.0.10/lista.m3u'); await send.click(); await see('Este endereço não é permitido');
    await url.fill(src.url('/pagina')); await page.getByLabel('Nome da lista').fill('Página'); await send.click(); await see('contém uma página da web'); await see('Falha');
    await row('Página').getByRole('button', { name: 'Excluir' }).click(); await row('Página').waitFor({ state: 'detached' });
    state.slow = 1500;
    await url.fill(src.url('/lista?username=ana&password=segredo')); await page.getByLabel('Nome da lista').fill('Meu link');
    await page.locator('form .field', { hasText: 'Atualização automática' }).locator('select').selectOption('24'); await send.click();
    await see('Baixando a lista'); await shot('08-link-processando');
    const result = page.locator('.import--success', { hasText: 'Meu link' }); await result.waitFor({ timeout: 10000 });
    assert.equal(await cell(result, 'Armazenados'), '62'); state.slow = 0; state.hits = 0;
    await shot('09-link-pronto');
    assert.equal((await page.content()).includes('segredo'), false);
    await url.fill(src.url('/lista?username=ana&password=segredo')); await send.click(); await see('Este link já está cadastrado');
    await go('/categoria/esportes'); await card('Esporte Total').waitFor();
    await go('/categoria/filmes'); await see('40 de 64'); await page.getByRole('button', { name: 'Carregar mais' }).click();
    await cards(64);
  });

  await step('atualização do link: troca, remove e não duplica', async () => {
    state.version = 2; await go('/listas'); await row('Meu link').getByRole('button', { name: 'Atualizar' }).click();
    await see('processada: 62 itens'); await go('/buscar?q=título que'); await card('Título Que Entra').waitFor();
    await cards(1);
    state.down = true; await go('/listas'); await row('Meu link').getByRole('button', { name: 'Atualizar' }).click();
    await see('Falha na atualização'); await see('A fonte respondeu com erro (HTTP 503)');
    assert.match(await row('Meu link').innerText(), /62 itens/); state.down = false;
  });

  await step('detalhes da lista: busca, filtro, edição e histórico', async () => {
    await row('Meu link').locator('a').first().click(); await see('Histórico de processamento'); assert.equal(await page.locator('.import').count(), 1); await shot('10-lista-detalhes');
    await page.getByLabel('Pesquisar nesta lista').fill('coleção 07'); await cards(1);
    await page.getByLabel('Pesquisar nesta lista').fill(''); await page.locator('.filters select').selectOption('filmes-drama');
    await cards(1);
    await page.getByRole('button', { name: 'Editar' }).click(); await page.locator('.modal input').first().fill('Link renomeado');
    await page.getByRole('button', { name: 'Salvar' }).click(); await page.getByRole('heading', { name: 'Link renomeado' }).waitFor();
  });

  await step('desativar, nova versão do arquivo e excluir', async () => {
    await go('/listas'); await row('Link renomeado').getByRole('checkbox').click(); await see('Lista desativada');
    await go('/buscar?q=coleção'); await see('Nenhum resultado encontrado');
    await go('/listas'); await row('canais').locator('input[type=file]').setInputFiles({ name: 'canais-v2.m3u', mimeType: 'text/plain', buffer: Buffer.from(fileList.replace('Canal Teste HD', 'Canal Renomeado')) });
    await see('processada: 6 itens'); await go('/ao-vivo'); await card('Canal Renomeado').waitFor();
    await go('/minha-lista'); await see('Salvos (1)'); // preservada na atualização
    await go('/listas'); await row('Link renomeado').getByRole('button', { name: 'Excluir' }).click(); await row('Link renomeado').waitFor({ state: 'detached' });
  });

  await step('dados persistem com o servidor reiniciado; falha de comunicação é tratada', async () => {
    await stopApp(); await page.locator('.sidebar').getByRole('link', { name: 'Filmes' }).click(); await see('Não foi possível falar com o servidor');
    await startApp(); await page.getByRole('button', { name: 'Tentar novamente' }).click(); await card('Jornada na Serra').waitFor();
    await page.reload(); await card('Jornada na Serra').waitFor();
  });

  await step('perfil infantil só vê conteúdo Livre', async () => {
    const link = await (async () => { await go('/buscar?q=jornada'); await card('Jornada').click(); await page.waitForURL(/titulo/); return new URL(page.url()).hash.slice(1); })();
    await go('/perfis'); await page.getByRole('button', { name: 'Adicionar perfil' }).click();
    await page.locator('.modal').getByLabel('Nome').fill('Bia'); await page.locator('.modal .switch').first().click(); await page.getByRole('button', { name: 'Salvar' }).click();
    await page.getByRole('button', { name: /Bia/ }).click(); await card('Turma do Bosque').waitFor(); assert.equal(await page.getByText('Jornada na Serra').count(), 0);
    await go(link); await see('Título indisponível neste perfil');
    await go('/perfis'); await page.getByRole('button', { name: /^A\s*Ana|Ana/ }).first().click(); await card('Jornada na Serra').waitFor();
  });

  await step('catálogo de demonstração liga e desliga', async () => {
    await go('/listas'); await page.locator('.switch-row .switch').first().click(); await go('/buscar?q=ian hu'); await see('Ian Hubert'); await card('Tears of Steel').waitFor();
    await go('/listas'); await page.locator('.switch-row .switch').first().click(); await go('/buscar?q=sintel'); await see('Nenhum resultado encontrado');
  });

  await step('conta: editar dados, senha, sair e entrar', async () => {
    await go('/configuracoes'); await see('Listas e links'); await shot('11-configuracoes');
    await page.getByLabel('Nome').fill('Ana Lima'); await page.getByRole('button', { name: 'Salvar dados' }).click(); await see('Dados da conta atualizados');
    await page.getByLabel('Senha atual').fill('errada-123'); await page.getByLabel('Nova senha').fill('outra-senha'); await page.getByRole('button', { name: 'Salvar nova senha' }).click(); await see('Senha atual incorreta.');
    await page.getByLabel('Senha atual').fill('senha-forte'); await page.getByRole('button', { name: 'Salvar nova senha' }).click(); await see('Senha alterada');
    await page.getByRole('button', { name: 'Sair da conta' }).click(); await page.getByRole('heading', { name: 'Entrar' }).waitFor(); await page.getByLabel('E-mail').fill('ana@teste.com');
    await page.locator('input[type=password]').fill('senha-forte'); await page.getByRole('button', { name: 'Entrar', exact: true }).click(); await see('E-mail ou senha incorretos.');
    await page.locator('input[type=password]').fill('outra-senha'); await page.getByRole('button', { name: 'Entrar', exact: true }).click(); await see('Quem está assistindo?');
  });

  await step('celular: mesmas telas, sem rolagem lateral', async () => {
    const old = page; page = await newPage({ width: 390, height: 844 }); await page.goto(APP);
    await page.getByLabel('E-mail').fill('ana@teste.com'); await page.locator('input[type=password]').fill('outra-senha'); await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: /Ana/ }).first().click();
    for (const [h, t, n] of [['/', 'Adicionados recentemente', '12-celular-inicio'], ['/listas', 'Adicionar conteúdo', '13-celular-listas'], ['/ao-vivo', 'Canal Renomeado', null], ['/categorias', 'Categorias', null], ['/configuracoes', 'Listas e links', null]]) {
      await go(h); await see(t); await page.waitForTimeout(300); if (n) await shot(n);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(over <= 0, `${h}: ${over}px de rolagem lateral`);
    }
    await go('/listas'); await page.locator('.my-lists a').first().click(); await see('Histórico de processamento');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    await page.context().close(); page = old;
  });

  await step('conta de teste do README entra direto', async () => {
    const old = page; page = await newPage({ width: 1440, height: 900 }); await page.goto(APP);
    await page.getByLabel('E-mail').fill('teste@telaplay.test'); await page.locator('input[type=password]').fill('TelaPlay@2026'); await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Infantil' }).waitFor(); await page.getByRole('button', { name: 'Teste' }).click(); await see('Seu catálogo está vazio');
    await page.context().close(); page = old;
  });

  await step('nenhum erro de JavaScript', async () => assert.deepEqual(problems, []));
  console.log(`\n${passed} etapas aprovadas.`);
} catch { console.log('\nProblemas no navegador:', problems); process.exitCode = 1; } finally {
  await browser.close(); if (app.exitCode === null) await stopApp(); await src.close();
}
