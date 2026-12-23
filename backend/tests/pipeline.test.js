import test from 'node:test';
import assert from 'node:assert/strict';
import { readRecords } from '../src/services/importPipeline.js';
import { decodeText, detectFormat } from '../src/services/parsers/index.js';
import { M3U } from './helpers.js';

const read = (t, maxItems = 1000) => readRecords(t, { maxItems });
const code = (c) => (e) => e.code === c;

test('M3U: conta, valida, detecta duplicados e classifica', async () => {
  const r = await read(M3U);
  assert.deepEqual([r.format, r.total, r.items, r.duplicated, r.rejected], ['m3u', 10, 6, 1, 3]);
  const by = Object.fromEntries(r.records.map((x) => [x.title, x]));
  const tv = by['TV Exemplo, Educação HD'];
  assert.equal(tv.type, 'canal'); assert.equal(tv.externalId, 'tvescola.br'); assert.equal(tv.image, 'http://img.exemplo.com/escola.png'); assert.deepEqual(tv.metadata.quality, ['HD']);
  const film = by['O Coelho Gigante (2008)'];
  assert.deepEqual([film.type, film.year, film.duration, film.rating], ['filme', 2008, 596, 'L']);
  assert.deepEqual(film.categories, [{ slug: 'filmes-animacao', name: 'Filmes | Animação' }]);
  const ep = by['Vila Nova S01E02'];
  assert.deepEqual([ep.type, ep.seriesTitle, ep.season, ep.episode], ['serie', 'Vila Nova', 1, 2]);
});

test('não inventa dados ausentes', async () => {
  const [r] = (await read('#EXTM3U\n#EXTINF:-1,Canal X\nhttp://a.com/x')).records;
  assert.deepEqual([r.year, r.rating, r.duration, r.image, r.synopsis, r.categories.length], [null, null, null, null, null, 0]);
});

test('aceita CRLF, BOM, EXTGRP, vírgula no grupo e lista só com endereços', async () => {
  const r = await read('\ufeff#EXTM3U\r\n#EXTINF:0 group-title="A, B",Nome\r\nhttp://a.com/1\r\n#EXTINF:0,Outro\r\n#EXTGRP:Grupo\r\nhttp://a.com/2\r\n');
  assert.deepEqual(r.records.map((x) => [x.title, x.categories[0].name]), [['Nome', 'A, B'], ['Outro', 'Grupo']]);
  const s = await read('https://a.com/videos/Meu_Filme.mp4\nhttps://a.com/123');
  assert.deepEqual([s.records[0].title, s.rejected], ['Meu Filme', 1]);
});

test('JSON: array e objeto; campos em português', async () => {
  const r = await read(JSON.stringify({ items: [{ nome: 'Filme A', url: 'https://a.com/a.mp4', tipo: 'filme', categoria: 'Drama', ano: 2001 }, { nome: 'Sem link' }, 7] }));
  assert.deepEqual([r.format, r.total, r.records.length, r.rejected, r.records[0].year, r.records[0].type], ['json', 3, 1, 2, 2001, 'filme']);
  await assert.rejects(read('{"a":1}'), code('FORMATO_INCOMPATIVEL'));
  await assert.rejects(read('[{'), code('FORMATO_INVALIDO'));
});

test('recusa conteúdo incompatível', async () => {
  for (const [t, c] of [['', 'LISTA_VAZIA'], ['   \n', 'LISTA_VAZIA'], ['<!DOCTYPE html><p>', 'FORMATO_INCOMPATIVEL'], ['bom dia', 'FORMATO_INCOMPATIVEL'], ['PK\u0000\u0001', 'FORMATO_INCOMPATIVEL'],
    ['#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\na.ts', 'TRANSMISSAO_UNICA']]) assert.throws(() => detectFormat(t), code(c), t);
  await assert.rejects(read('#EXTM3U\n'), code('LISTA_VAZIA'));
  await assert.rejects(read('#EXTM3U\n#EXTINF:-1,X\nftp://a/b'), code('SEM_REGISTROS_VALIDOS'));
  await assert.rejects(read(M3U, 5), code('LISTA_GRANDE_DEMAIS'));
});

test('neutraliza endereços perigosos e caracteres de controle', async () => {
  const r = await read('#EXTM3U\n#EXTINF:-1 tvg-logo="javascript:alert(1)",A\u0007\u202e B\nhttp://a.com/1\n#EXTINF:-1,Z\njavascript:alert(1)');
  assert.deepEqual([r.records[0].title, r.records[0].image, r.rejected], ['A B', null, 1]);
});

test('Latin-1 é convertido', () => assert.equal(decodeText(Buffer.from('Ação', 'latin1')), 'Ação'));
test('séries: formatos de temporada e episódio, sem confundir filmes e canais', async () => {
  const read1 = async (name, group = 'Séries', url = 'http://a.com/1.mp4') => (await read(`#EXTM3U\n#EXTINF:-1 group-title="${group}",${name}\n${url}`)).records.at(-1);
  for (const [name, series, season, episode, title] of [
    ['Vila S01E02', 'Vila', 1, 2, null], ['Vila - S1 E2 - O Nome', 'Vila', 1, 2, 'O Nome'], ['Vila T01E02', 'Vila', 1, 2, null], ['Vila T1:EP2', 'Vila', 1, 2, null], ['Vila (2010) S01E02', 'Vila (2010)', 1, 2, null],
    ['Vila 1x02', 'Vila', 1, 2, null], ['Vila [1x02] Nome', 'Vila', 1, 2, 'Nome'], ['Vila Temporada 1 Episódio 2', 'Vila', 1, 2, null], ['Vila - 1ª Temporada - Ep. 2', 'Vila', 1, 2, null], ['Vila Season 1 Episode 2', 'Vila', 1, 2, null],
    ['Vila Episódio 7', 'Vila', null, 7, null], ['Vila', 'Vila', null, null, null]]) {
    const r = await read1(name);
    assert.deepEqual([r.type, r.kind, r.seriesTitle, r.season, r.episode, r.metadata.episodeTitle ?? null], ['serie', 'episode', series, season, episode, title], name);
  }
  assert.equal((await read1('Vila S01E02', 'Lançamentos')).type, 'serie'); // o padrão já basta
  for (const [name, group, url, type] of [['Guerra Episódio 4', 'Filmes', undefined, 'filme'], ['Aventura 4x4', 'Carros', undefined, 'filme'], ['Canal 4x4', 'Séries 24h', 'http://a.com/live/1.ts', 'canal']]) {
    const r = await read1(name, group, url); assert.deepEqual([r.type, r.seriesTitle, r.episode], [type, null, null], name);
  }
});
test('série: junta grafias, dados iguais em todos os episódios e classificação mais alta', async () => {
  const ep = (n, a) => `#EXTINF:-1 group-title="Séries" ${a},${n}\nhttp://a.com/${encodeURIComponent(n)}.mp4`;
  const { records, items } = await read(['#EXTM3U', ep('Vila Nova S01E01', 'year="2010" parental-rating="12" plot="X"'), ep('VILA  NOVA - S01E02', 'year="2010" parental-rating="16" plot="Y"'), ep('Outra S01E01', 'parental-rating="L"'), ep('Outra S01E02', '')].join('\n'));
  assert.equal(items, 4);
  assert.deepEqual(records.filter((r) => r.kind === 'series').map((r) => [r.title, r.year, r.rating, r.synopsis]), [['Vila Nova', 2010, '16', null], ['Outra', null, null, null]]);
});
test('M3U Plus: atributos guardados, sem aspas e códigos de HTML', async () => {
  const [r] = (await read('#EXTM3U\n#EXTINF:-1 tvg-id="a.br" tvg-name="Tom" tvg-chno=7 genre="Comédia, Família" group-title="Infantil &amp; Cia",Tom &amp; Jerry &#39;40\nhttp://a.com/1.mp4')).records;
  assert.deepEqual([r.title, r.categories.map((c) => c.name), r.metadata.attrs], ["Tom & Jerry '40", ['Infantil & Cia', 'Comédia', 'Família'], { 'tvg-id': 'a.br', 'tvg-name': 'Tom', 'tvg-chno': '7', genre: 'Comédia, Família', 'group-title': 'Infantil &amp; Cia' }]);
});

test('filtro de domínios: só entram títulos transmitidos dos domínios permitidos', async () => {
  const m3u = '#EXTM3U\n#EXTINF:-1 group-title="Undefined",A\nhttps://tv.emissora.com/a.m3u8\n#EXTINF:-1 group-title="News;Kids",B\nhttps://emissora.com/b.m3u8\n#EXTINF:-1,C\nhttps://falsaemissora.com/c.m3u8\n#EXTINF:-1,D\nhttp://9.9.9.9/emissora.com/d.m3u8';
  const r = await readRecords(m3u, { maxItems: 10, streamHosts: ['emissora.com'] });
  assert.deepEqual([r.total, r.items, r.filtered, r.rejected], [4, 2, 2, 0]);
  assert.deepEqual(r.records.map((x) => [x.title, x.categories.map((c) => c.name)]), [['A', []], ['B', ['Notícias', 'Infantil']]]);
  await assert.rejects(readRecords(m3u, { maxItems: 10, streamHosts: ['outra.com'] }), code('NENHUM_PERMITIDO'));
});
