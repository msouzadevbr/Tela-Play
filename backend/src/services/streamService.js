// Repasse de vídeo e capas: o cliente pede ao TelaPlay+, e só o servidor conhece o endereço da fonte.
// Em transmissões HLS, os endereços dentro da playlist são trocados por códigos cifrados, que só este servidor lê.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { AppError, notFound } from '../utils/errors.js';
import { httpUrl } from '../utils/url.js';

const PLAYLIST = /mpegurl/i;
const SAFE_VIDEO = /^(video|audio)\/[\w.+-]+$|^application\/(mp4|octet-stream|dash\+xml)$|^text\/vtt$/i;
const SAFE_IMAGE = /^image\/[\w.+-]+$/i;
const IDLE_MS = 60000;

// Como o endereço deve ser reproduzido. "hls": playlist com trechos; "ts": MPEG-TS contínuo; "file": arquivo de vídeo.
const FILE = /\.(mp4|m4v|mov|webm|ogv|mkv|avi|wmv|flv|mpg|mpeg|3gp)$/i;
export function streamKind(url) {
  const u = new URL(url);
  const output = (u.searchParams.get('output') || u.searchParams.get('type') || '').toLowerCase();
  if (/\.m3u8$/i.test(u.pathname) || ['m3u8', 'hls'].includes(output)) return { stream: 'hls', container: null };
  if (/\.(ts|m2ts|mts|mpegts)$/i.test(u.pathname) || ['ts', 'mpegts'].includes(output)) return { stream: 'ts', container: 'ts' };
  const ext = u.pathname.match(FILE)?.[1].toLowerCase();
  return ext ? { stream: 'file', container: ext } : null;
}
// Endereço sem extensão: os primeiros bytes dizem o que é.
export function sniff(b) {
  if (b.subarray(0, 32).toString('utf8').replace(/^\ufeff/, '').trimStart().startsWith('#EXTM3U')) return { stream: 'hls', container: null };
  if (b[0] === 0x47 && (b.length <= 188 || b[188] === 0x47)) return { stream: 'ts', container: 'ts' };
  if (b.subarray(4, 8).toString('latin1') === 'ftyp') return { stream: 'file', container: 'mp4' };
  if (b.readUInt32BE?.(0) === 0x1a45dfa3) return { stream: 'file', container: b.includes('webm') ? 'webm' : 'mkv' };
  if (b.subarray(0, 4).toString('latin1') === 'RIFF') return { stream: 'file', container: 'avi' };
  if (b.subarray(0, 3).toString('latin1') === 'FLV') return { stream: 'file', container: 'flv' };
  return { stream: 'file', container: null };
}

export function streamService({ contents, settings, fetcher, log, direct = false }) {
  const sniffed = new Map(); // endereço sem extensão -> formato já descoberto
  let secret = settings.get('stream_secret');
  if (!secret) { secret = randomBytes(32).toString('base64'); settings.set('stream_secret', secret); }
  const key = Buffer.from(secret, 'base64');

  // O mesmo endereço gera sempre o mesmo código: numa transmissão ao vivo, o player reconhece os trechos que já baixou.
  function seal(id, url) {
    const iv = createHmac('sha256', key).update(`${id}\n${url}`).digest().subarray(0, 12);
    const c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(id));
    return Buffer.concat([iv, c.update(url, 'utf8'), c.final(), c.getAuthTag()]).toString('base64url');
  }
  function unseal(id, token) {
    try {
      const b = Buffer.from(token, 'base64url');
      const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(id)).setAuthTag(b.subarray(-16));
      return d.update(b.subarray(12, -16), undefined, 'utf8') + d.final('utf8');
    } catch { throw notFound('Trecho de vídeo não encontrado.'); }
  }

  function rewrite(text, base, id, prefix) {
    const swap = (value) => {
      let u = null;
      try { u = httpUrl(new URL(value, base).href); } catch { /* endereço inválido */ }
      return u ? prefix + seal(id, u.href) : null;
    };
    return text.split(/\r?\n/).map((line) => {
      const l = line.trim();
      if (!l) return '';
      if (!l.startsWith('#')) return swap(l) ?? '';
      // Só as marcas do HLS passam: um comentário poderia trazer o endereço da fonte.
      if (!l.startsWith('#EXT')) return '';
      return l.replace(/URI="([^"]*)"/g, (all, v) => (v.startsWith('data:') ? all : `URI="${swap(v) ?? ''}"`));
    }).join('\n');
  }

  const unavailable = () => new AppError(502, 'TITULO_INDISPONIVEL', 'Este título está fora do ar no momento. Tente novamente mais tarde.');

  async function relay(req, res, url, { safe, fallback, playlist, headers = {} }) {
    const gone = new AbortController();
    res.on('close', () => gone.abort());
    let up;
    try { up = await fetcher.open(url, req.headers.range ? { range: req.headers.range } : {}, gone.signal); } catch (e) {
      if (gone.signal.aborted) return;
      log.warn({ event: 'media.error', code: e.code }, 'fonte de mídia indisponível'); // sem o endereço: pode ter credenciais
      throw unavailable();
    }
    const { res: src, url: finalUrl } = up;
    const status = src.statusCode;
    const type = (src.headers['content-type'] || '').split(';')[0].trim();
    if (![200, 206, 416].includes(status)) {
      src.destroy();
      log.warn({ event: 'media.error', status }, 'fonte de mídia recusou o pedido');
      throw unavailable();
    }
    if (playlist && status !== 416 && (PLAYLIST.test(type) || /\.m3u8$/i.test(finalUrl.pathname))) {
      let body;
      try { body = (await fetcher.readBody(src)).toString('utf8'); } catch { src.destroy(); if (gone.signal.aborted) return; throw unavailable(); }
      if (!body.replace(/^\ufeff/, '').trimStart().startsWith('#EXTM3U')) throw unavailable();
      res.status(200).set('Content-Type', 'application/vnd.apple.mpegurl').send(playlist(body, finalUrl));
      return;
    }
    // Só tipos de mídia: a resposta sai do nosso endereço e nunca pode ser interpretada como página.
    if (!safe.test(type) && safe === SAFE_IMAGE) { src.destroy(); throw unavailable(); }
    res.status(status).set({ 'Content-Type': safe.test(type) ? type : fallback, 'Content-Security-Policy': "default-src 'none'; sandbox", ...headers });
    for (const h of ['content-length', 'content-range', 'accept-ranges']) if (src.headers[h]) res.setHeader(h, src.headers[h]);
    if (req.method === 'HEAD') { src.destroy(); res.end(); return; }
    // Fonte muda por muito tempo é encerrada; com o vídeo pausado, a espera é do nosso lado e a conexão fica.
    src.setTimeout(IDLE_MS, () => { if (!res.writableNeedDrain) src.destroy(new Error('fonte sem resposta')); });
    try { await pipeline(src, res); } catch { /* o cliente saiu ou a fonte caiu: o player pede de novo de onde parou */ }
  }

  const find = (id) => contents.media(id) || (() => { throw notFound('Título não encontrado.'); })();
  // A série não tem vídeo: quem toca é o episódio.
  const playable = (id) => { const c = find(id); if (c.kind === 'series') throw new AppError(409, 'ESCOLHA_UM_EPISODIO', 'Escolha um episódio para assistir.'); return c; };

  async function kindOf(url) {
    const known = streamKind(url) || sniffed.get(url);
    if (known) return known;
    let head;
    try { head = await fetcher.probe(url, { bytes: 512 }); } catch (e) { log.warn({ event: 'media.error', code: e.code }, 'fonte de mídia indisponível'); throw unavailable(); }
    const kind = sniff(head);
    if (sniffed.size > 5000) sniffed.clear();
    sniffed.set(url, kind);
    return kind;
  }
  const video = { safe: SAFE_VIDEO, fallback: 'application/octet-stream' };
  return {
    // O que o player precisa para tocar. O endereço da fonte só aparece com PLAYBACK_MODE=direct.
    async playback(item) {
      const { url } = playable(item.id);
      const { stream, container } = await kindOf(url);
      return { id: item.id, title: item.title, type: item.type, live: item.type === 'canal', stream, container, src: direct ? url : `/media/${encodeURIComponent(item.id)}/play` };
    },
    // A playlist fica em /media/ID/play; os trechos, em /media/ID/play/CODIGO. Os endereços são relativos.
    play: (req, res, id) => relay(req, res, playable(id).url, { ...video, playlist: (t, base) => rewrite(t, base, id, 'play/') }),
    part: (req, res, id, token) => { find(id); return relay(req, res, unseal(id, token), { ...video, playlist: (t, base) => rewrite(t, base, id, '') }); },
    image(req, res, id) {
      const { image } = find(id);
      if (!image) throw notFound('Título sem capa.');
      return relay(req, res, image, { safe: SAFE_IMAGE, headers: { 'Cache-Control': 'private, max-age=86400' } });
    },
  };
}
