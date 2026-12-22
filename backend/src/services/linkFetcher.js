// Busca segura de links (proteção contra SSRF).
// O endereço é resolvido, TODOS os IPs são conferidos e a conexão usa exatamente o IP conferido
// (sem segunda consulta de DNS). Cada redirecionamento passa pela mesma conferência.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import ipaddr from 'ipaddr.js';
import { AppError, badRequest, unprocessable } from '../utils/errors.js';

// Portas de serviços que não são web, mesmo em IPs públicos.
const BLOCKED_PORTS = new Set([1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 53, 69, 110, 111, 135, 137, 139, 143, 161, 389, 445, 465, 514, 587, 636, 993, 995,
  1433, 1521, 2049, 2375, 2376, 3306, 3389, 5432, 5672, 5900, 6379, 6443, 9200, 9300, 10250, 11211, 27017]);

export function isPublicIp(address) {
  if (!ipaddr.isValid(address)) return false;
  // process() converte IPv4 embutido em IPv6 (::ffff:127.0.0.1) antes da classificação.
  return ipaddr.process(address).range() === 'unicast';
}

export function createLinkFetcher(opts, { lookup = dns.lookup } = {}) {
  const devAllowed = (u) => opts.devAllowPrivate.includes(u.host);
  const hostAllowed = (h) => !opts.allowedHosts.length || opts.allowedHosts.some((a) => h === a || h.endsWith('.' + a));
  const blocked = () => new AppError(422, 'LINK_NAO_PERMITIDO', 'Este endereço não é permitido. Use um link público da internet.');

  // Validação de estrutura: não acessa a rede.
  function check(value) {
    let u;
    try { u = new URL(String(value).trim()); } catch { throw badRequest('LINK_INVALIDO', 'O link informado não é um endereço válido.'); }
    if (!['http:', 'https:'].includes(u.protocol)) throw badRequest('LINK_INVALIDO', 'Use um link que comece com http:// ou https://.');
    if (u.username || u.password) throw badRequest('LINK_INVALIDO', 'Links com usuário e senha antes do endereço (usuario:senha@) não são aceitos.');
    u.hash = '';
    if (devAllowed(u)) return u;
    const host = u.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
    if (!hostAllowed(host) || BLOCKED_PORTS.has(Number(u.port))) throw blocked();
    if (net.isIP(host) ? !isPublicIp(host) : !host.includes('.') || /\.(localhost|local|internal|intranet|lan|home|corp|arpa)$/.test(host)) throw blocked();
    return u;
  }

  const safeLookup = (hostname, options, cb) => lookup(hostname, { all: true, verbatim: true }, (err, list) => {
    if (err) return cb(err);
    if (!list.length || list.some((a) => !isPublicIp(a.address))) return cb(blocked());
    const usable = options.family === 4 || options.family === 6 ? list.filter((a) => a.family === options.family) : list;
    if (!usable.length) return cb(Object.assign(new Error('sem endereço'), { code: 'ENOTFOUND' }));
    return options.all ? cb(null, usable) : cb(null, usable[0].address, usable[0].family);
  });

  function request(u, headers, signal) {
    return new Promise((resolve, reject) => {
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.request(u, {
        method: 'GET', signal, agent: false, headers: { 'user-agent': 'TelaPlay/1.0', accept: '*/*', 'accept-encoding': 'gzip, deflate, br', ...headers },
        ...(devAllowed(u) ? {} : { lookup: safeLookup }),
      }, resolve);
      req.on('error', reject);
      req.end();
    });
  }

  async function readBody(res) {
    const declared = Number(res.headers['content-length']);
    const tooBig = () => new AppError(413, 'LISTA_GRANDE_DEMAIS', `A fonte passa do limite de ${Math.round(opts.maxBytes / 1048576)} MB.`);
    if (declared > opts.maxBytes) throw tooBig();
    const enc = (res.headers['content-encoding'] || '').toLowerCase();
    const unzip = enc === 'gzip' || enc === 'x-gzip' ? createGunzip() : enc === 'br' ? createBrotliDecompress() : enc === 'deflate' ? createInflate() : null;
    let stream = res;
    if (unzip) { res.on('error', (e) => unzip.destroy(e)); stream = res.pipe(unzip); }
    const chunks = [];
    let size = 0;
    // O limite vale para o conteúdo já descompactado (evita "bombas" de compressão).
    for await (const c of stream) { size += c.length; if (size > opts.maxBytes) throw tooBig(); chunks.push(c); }
    return Buffer.concat(chunks);
  }

  function translate(e, signal) {
    if (e instanceof AppError) return e;
    if (signal.aborted) return new AppError(504, 'TEMPO_ESGOTADO', 'A fonte demorou demais para responder.');
    if (['ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) return new AppError(502, 'FONTE_INDISPONIVEL', 'O endereço não foi encontrado. Confira se o link está correto.');
    if (/^Z_|^ERR__?(BROTLI|ZLIB)/.test(e.code || '')) return unprocessable('FORMATO_INCOMPATIVEL', 'A fonte respondeu com dados corrompidos.');
    return new AppError(502, 'FALHA_CONEXAO', 'Não foi possível conectar à fonte. Ela pode estar fora do ar.');
  }

  async function fetchLink(value, { etag, lastModified } = {}) {
    let u = check(value);
    const signal = AbortSignal.timeout(opts.timeoutMs); // prazo total, incluindo redirecionamentos e download
    const headers = { ...(etag ? { 'if-none-match': etag } : {}), ...(lastModified ? { 'if-modified-since': lastModified } : {}) };
    let res;
    try {
      for (let hop = 0; ; hop++) {
        res = await request(u, headers, signal);
        const s = res.statusCode;
        if (s >= 300 && s < 400 && s !== 304 && res.headers.location) {
          res.destroy();
          if (hop >= opts.maxRedirects) throw new AppError(502, 'REDIRECIONAMENTOS_DEMAIS', 'O link redireciona vezes demais.');
          let next;
          try { next = new URL(res.headers.location, u); } catch { throw new AppError(502, 'FONTE_INDISPONIVEL', 'A fonte redirecionou para um endereço inválido.'); }
          u = check(next.href);
          continue;
        }
        if (s === 304) { res.destroy(); return { notModified: true }; }
        if (s === 401 || s === 403) throw new AppError(502, 'ACESSO_NEGADO', `A fonte recusou o acesso (HTTP ${s}). Confira se o link é válido e se você tem permissão.`);
        if (s === 404 || s === 410) throw new AppError(502, 'FONTE_INDISPONIVEL', `A lista não existe mais neste endereço (HTTP ${s}).`);
        if (s < 200 || s >= 300) throw new AppError(502, 'FONTE_INDISPONIVEL', `A fonte respondeu com erro (HTTP ${s}).`);
        const body = await readBody(res);
        if (!body.length) throw unprocessable('RESPOSTA_VAZIA', 'A fonte respondeu sem conteúdo.');
        return { body, etag: res.headers.etag || null, lastModified: res.headers['last-modified'] || null };
      }
    } catch (e) {
      res?.destroy();
      throw translate(e, signal);
    }
  }

  return { check, fetch: fetchLink };
}
