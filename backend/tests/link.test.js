import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { createLinkFetcher, isPublicIp } from '../src/services/linkFetcher.js';
import { source } from './helpers.js';

const base = { timeoutMs: 400, maxRedirects: 2, maxBytes: 2000, allowedHosts: [], devAllowPrivate: [] };
const code = (c) => (e) => { assert.equal(e.code, c, e.message); return true; };

test('SSRF: IPs internos, reservados e mapeados não são públicos', () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', '2002:7f00:1::', 'x']) assert.equal(isPublicIp(ip), false, ip);
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.equal(isPublicIp(ip), true, ip);
});

test('SSRF: endereços recusados antes de qualquer acesso', () => {
  const f = createLinkFetcher(base);
  for (const u of ['http://localhost/a', 'http://127.0.0.1/a', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:10.0.0.1]/', 'http://169.254.169.254/latest', 'http://servidor/x', 'http://app.internal/x', 'http://x.localhost/', 'http://127.0.0.1./', 'http://exemplo.com:6379/', 'http://exemplo.com:22/']) assert.throws(() => f.check(u), code('LINK_NAO_PERMITIDO'), u);
  for (const u of ['', 'abc', 'file:///etc/passwd', 'gopher://a.com', 'http://u:p@a.com/']) assert.throws(() => f.check(u), code('LINK_INVALIDO'), u);
  assert.equal(f.check('https://exemplo.com:8080/l.m3u#a').href, 'https://exemplo.com:8080/l.m3u');
  assert.throws(() => createLinkFetcher({ ...base, allowedHosts: ['bom.com'] }).check('http://mau.com/'), code('LINK_NAO_PERMITIDO'));
  assert.ok(createLinkFetcher({ ...base, allowedHosts: ['bom.com'] }).check('http://cdn.bom.com/'));
});

test('SSRF: domínio público que resolve para IP interno é bloqueado (inclusive resposta mista)', async () => {
  for (const list of [[{ address: '127.0.0.1', family: 4 }], [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }]]) {
    let calls = 0;
    const f = createLinkFetcher(base, { lookup: (h, o, cb) => { calls++; cb(null, list); } });
    await assert.rejects(f.fetch('http://rebind.exemplo.com/'), code('LINK_NAO_PERMITIDO'));
    assert.equal(calls, 1);
  }
});

test('erros da fonte viram mensagens claras', async (t) => {
  const s = await source((req, res) => {
    const p = req.url;
    if (p === '/ok') { res.setHeader('etag', '"v1"'); if (req.headers['if-none-match'] === '"v1"') { res.statusCode = 304; return res.end(); } return res.end('#EXTM3U'); }
    if (p === '/gz') { res.setHeader('content-encoding', 'gzip'); return res.end(gzipSync('#EXTM3U')); }
    if (p === '/bomba') { res.setHeader('content-encoding', 'gzip'); return res.end(gzipSync('a'.repeat(1e6))); }
    if (p === '/corrompido') { res.setHeader('content-encoding', 'gzip'); return res.end('nada'); }
    if (p === '/interno') { res.writeHead(302, { location: 'http://169.254.169.254/' }); return res.end(); }
    if (p === '/arquivo') { res.writeHead(302, { location: 'file:///etc/passwd' }); return res.end(); }
    if (p === '/volta') { res.writeHead(302, { location: '/volta' }); return res.end(); }
    if (p === '/segue') { res.writeHead(301, { location: '/ok' }); return res.end(); }
    if (p === '/grande') return res.end('x'.repeat(5000));
    if (p === '/infinito') { const i = setInterval(() => res.write('x'), 50); res.on('close', () => clearInterval(i)); return; }
    if (p === '/lento') return;
    if (p === '/vazio') return res.end();
    if (p === '/cai') return req.socket.destroy();
    res.statusCode = Number(p.slice(1)); res.end('x');
  });
  t.after(s.close);
  const f = createLinkFetcher({ ...base, devAllowPrivate: [s.host] });
  assert.equal((await f.fetch(s.url('/ok'))).body.toString(), '#EXTM3U');
  assert.equal((await f.fetch(s.url('/gz'))).body.toString(), '#EXTM3U');
  assert.equal((await f.fetch(s.url('/segue'))).etag, '"v1"');
  assert.deepEqual(await f.fetch(s.url('/ok'), { etag: '"v1"' }), { notModified: true });
  for (const [p, c] of Object.entries({ bomba: 'LISTA_GRANDE_DEMAIS', corrompido: 'FORMATO_INCOMPATIVEL', interno: 'LINK_NAO_PERMITIDO', arquivo: 'LINK_INVALIDO', volta: 'REDIRECIONAMENTOS_DEMAIS', grande: 'LISTA_GRANDE_DEMAIS', infinito: 'TEMPO_ESGOTADO', lento: 'TEMPO_ESGOTADO', vazio: 'RESPOSTA_VAZIA', cai: 'FALHA_CONEXAO', 403: 'ACESSO_NEGADO', 404: 'FONTE_INDISPONIVEL', 500: 'FONTE_INDISPONIVEL' })) {
    await assert.rejects(f.fetch(s.url('/' + p)), code(c), p);
  }
});
