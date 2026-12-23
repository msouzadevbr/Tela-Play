// Repasse de vídeo e capas: funciona sem revelar o endereço da fonte.
import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { streamKind } from '../src/services/streamService.js';
import { setup, source } from './helpers.js';

const VIDEO = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));

test('vídeo, HLS e capas chegam ao cliente sem o endereço nem a credencial da fonte', async (t) => {
  const seen = [];
  const src = await source((req, res) => {
    seen.push(req.url);
    const p = req.url.split('?')[0];
    if (p === '/lista') {
      return res.end(['#EXTM3U', '#EXTINF:60 tvg-logo="/x",Filme', src.url('/movie/joao/segredo/1.mp4'), `#EXTINF:-1 tvg-logo="${src.url('/capa.png?k=segredo')}",Canal`, src.url('/live/joao/segredo/2.m3u8'),
        '#EXTINF:60,Página', src.url('/movie/joao/segredo/pagina.mp4'), '#EXTINF:60,Fora', src.url('/movie/joao/segredo/fora.mp4'), '#EXTINF:60,Interno', src.url('/movie/joao/segredo/interno.mp4')].join('\n'));
    }
    if (p.endsWith('1.mp4')) {
      const r = /bytes=(\d+)-(\d+)/.exec(req.headers.range || '');
      const body = r ? VIDEO.subarray(+r[1], +r[2] + 1) : VIDEO;
      res.writeHead(r ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': body.length, 'set-cookie': 'a=segredo', 'x-origem': 'segredo', ...(r ? { 'content-range': `bytes ${r[1]}-${r[2]}/${VIDEO.length}` } : {}) });
      return res.end(body);
    }
    if (p.endsWith('2.m3u8')) { res.writeHead(302, { location: '/token/segredo/principal.m3u8' }); return res.end(); }
    if (p.endsWith('principal.m3u8')) { res.setHeader('content-type', 'application/x-mpegURL'); return res.end('#EXTM3U\n# fonte: segredo\n#EXT-X-STREAM-INF:BANDWIDTH=1\nsub/baixa.m3u8?t=segredo\n'); }
    if (p.endsWith('baixa.m3u8')) return res.end(`#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="${src.url('/chave?segredo')}"\n#EXTINF:5,\nt0.ts\n`);
    if (p.endsWith('t0.ts')) { res.setHeader('content-type', 'video/mp2t'); return res.end('TRECHO'); }
    if (p === '/capa.png') { res.setHeader('content-type', 'image/png'); return res.end('PNG'); }
    if (p.endsWith('pagina.mp4')) { res.setHeader('content-type', 'text/html'); return res.end('<script>alert(1)</script>'); }
    if (p.endsWith('interno.mp4')) { res.writeHead(302, { location: 'http://169.254.169.254/' }); return res.end(); }
    res.statusCode = 403; res.end('segredo');
  });
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host }); t.after(async () => { await s.close(); await src.close(); });
  const adm = await s.user('admin'), { agent } = await s.user();
  await s.finish(adm.agent, await adm.agent.put('/api/admin/source').send({ url: src.url('/lista?username=joao&password=segredo') }));
  const list = await agent.get('/api/catalog');
  const by = Object.fromEntries(list.body.data.map((c) => [c.title, c]));
  const clean = (r) => assert.equal(new RegExp(`segredo|${src.host}`).test(JSON.stringify([r.text, r.headers])), false, r.text);
  clean(list); clean(await agent.get('/api/catalog/home'));
  const open = async (title) => { clean(await agent.get(`/api/catalog/${by[title].id}`)); const r = await agent.get(`/api/player/${by[title].id}`); clean(r); return r.body.data; };

  const film = await open('Filme');
  assert.equal(film.stream, 'file');
  const part = await agent.get('/api' + film.src).set('Range', 'bytes=10-19').buffer(true);
  clean(part);
  assert.deepEqual([part.status, part.headers['content-range'], part.headers['content-type'], [...part.body]], [206, 'bytes 10-19/5000', 'video/mp4', [...VIDEO.subarray(10, 20)]]);
  assert.equal((await agent.get('/api' + film.src)).body.length, 5000);
  assert.equal((await request(s.app).get('/api' + film.src)).status, 401); // sem login, sem vídeo

  const tv = await open('Canal');
  assert.equal(tv.stream, 'hls');
  const lines = (r) => r.text.split('\n').filter((l) => l && !l.startsWith('#'));
  const text = (u) => agent.get(u).buffer(true).parse((r, cb) => { let d = ''; r.on('data', (c) => { d += c; }); r.on('end', () => cb(null, d)); }).then((r) => Object.assign(r, { text: r.body }));
  const main = await text('/api' + tv.src); clean({ text: main.text, headers: main.headers });
  const base = 'http://x/api' + tv.src;
  const low = new URL(lines(main)[0], base).pathname;
  const media = await text(low); clean({ text: media.text, headers: media.headers });
  assert.match(media.text, /#EXT-X-KEY:METHOD=AES-128,URI="[\w-]+"/);
  assert.equal((await text(low)).text, media.text); // mesmos códigos a cada leitura
  const seg = await text(new URL(lines(media)[0], 'http://x' + low).pathname);
  assert.deepEqual([seg.text, seg.headers['content-type']], ['TRECHO', 'video/mp2t']);
  assert.ok(seen.some((u) => u.endsWith('/token/segredo/sub/t0.ts')));
  assert.equal((await agent.get(`/api/media/${film.id}/play/${lines(main)[0].split('/').pop()}`)).status, 404); // código preso ao título
  assert.equal((await agent.get(`/api/media/${film.id}/play/abc`)).status, 404);

  const cover = await agent.get('/api' + by.Canal.image);
  assert.deepEqual([cover.status, cover.headers['content-type'], String(cover.body)], [200, 'image/png', 'PNG']);
  const page = await agent.get('/api' + (await open('Página')).src);
  assert.equal(page.headers['content-type'], 'application/octet-stream'); // nunca vira página do nosso endereço
  for (const n of ['Fora', 'Interno']) { const r = await agent.get('/api' + (await open(n)).src); clean(r); assert.deepEqual([r.status, r.body.error.code], [502, 'TITULO_INDISPONIVEL']); }

  // Conta bloqueada para de receber na hora; fonte desativada também.
  const id = (await adm.agent.get('/api/admin/sources')).body.data.find((l) => l.id !== 'demo').id;
  await adm.agent.patch(`/api/admin/sources/${id}`).send({ active: false });
  assert.equal((await agent.get('/api' + film.src)).status, 404);
});

test('PLAYBACK_MODE=direct entrega o endereço original', async (t) => {
  const s = setup({ PLAYBACK_MODE: 'direct' }); t.after(s.close);
  const { agent } = await s.user('admin');
  await s.publish(agent, '#EXTM3U\n#EXTINF:1,A\nhttps://a.com/1.m3u8');
  const c = (await agent.get('/api/catalog')).body.data[0];
  assert.deepEqual((({ src, stream }) => [src, stream])((await agent.get(`/api/player/${c.id}`)).body.data), ['https://a.com/1.m3u8', 'hls']);
});

test('player: reconhece HLS, MPEG-TS e arquivos, pelo endereço ou pelos primeiros bytes', async (t) => {
  for (const [u, k] of [['http://a/1.m3u8?x', 'hls'], ['http://a/play?output=m3u8', 'hls'], ['http://a/1.TS', 'ts'], ['http://a/play?output=ts', 'ts'], ['http://a/1.mkv', 'file:mkv'], ['http://a/live/u/p/1', null]]) {
    const r = streamKind(u); assert.equal(r && (r.stream === 'file' ? `file:${r.container}` : r.stream), k, u);
  }
  const ts = Buffer.alloc(376); ts[0] = ts[188] = 0x47;
  const bodies = { '/1': ts, '/2': '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\na.ts', '/3': Buffer.from('\0\0\0\x18ftypmp42', 'latin1'), '/4': Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2]) };
  const seen = [];
  const src = await source((req, res) => {
    if (req.url === '/lista') return res.end('#EXTM3U\n' + [1, 2, 3, 4, 5].map((n) => `#EXTINF:-1,C${n}\n${src.url('/' + n)}`).join('\n'));
    seen.push(req.url);
    if (!bodies[req.url]) { res.statusCode = 404; return res.end(); }
    return res.end(bodies[req.url]);
  });
  const s = setup({ LINK_DEV_ALLOW_PRIVATE: src.host }); t.after(async () => { await s.close(); await src.close(); });
  const { agent } = await s.user('admin');
  await s.finish(agent, await agent.put('/api/admin/source').send({ url: src.url('/lista') }));
  const list = (await agent.get('/api/catalog?sort=az')).body.data;
  const play = async (i) => { const { data, error } = (await agent.get(`/api/player/${list[i].id}`)).body; return data ? `${data.stream}:${data.container}:${data.live}` : error.code; };
  assert.deepEqual([await play(0), await play(1), await play(2), await play(3), await play(4), await play(0)], ['ts:ts:true', 'hls:null:true', 'file:mp4:true', 'file:mkv:true', 'TITULO_INDISPONIVEL', 'ts:ts:true']);
  assert.equal(seen.filter((u) => u === '/1').length, 1); // descoberto uma vez, não abre a fonte de novo
});
