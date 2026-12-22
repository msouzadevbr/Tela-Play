import test from 'node:test';
import assert from 'node:assert/strict';
import { readRecords } from '../src/services/importPipeline.js';
import { decodeText, detectFormat } from '../src/services/parsers/index.js';
import { M3U } from './helpers.js';

const read = (t, maxItems = 1000) => readRecords(t, { maxItems });
const code = (c) => (e) => e.code === c;

test('M3U: conta, valida, detecta duplicados e classifica', async () => {
  const r = await read(M3U);
  assert.deepEqual([r.format, r.total, r.records.length, r.duplicated, r.rejected], ['m3u', 10, 6, 1, 3]);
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
