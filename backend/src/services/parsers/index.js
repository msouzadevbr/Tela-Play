// Identifica o formato pelo conteúdo (não pela extensão) e escolhe o leitor.
// Um .m3u8 pode ser duas coisas: uma lista de conteúdos (catálogo) ou a playlist de um único vídeo HLS, com seus trechos.
// A primeira é importada; a segunda é recusada aqui e só serve como endereço de um título, que o player reproduz.
// Para aceitar um formato novo: criar o leitor, que emite registros brutos, e registrá-lo aqui.
import { unprocessable } from '../../utils/errors.js';
import { parseM3u } from './m3u.js';
import { parseJson } from './json.js';

export const PARSERS = { m3u: parseM3u, json: parseJson };

export function detectFormat(text) {
  const head = text.slice(0, 4096).replace(/^\ufeff/, '').trimStart();
  if (!head) throw unprocessable('LISTA_VAZIA', 'O conteúdo recebido está vazio.');
  if (head.includes('\u0000')) throw unprocessable('FORMATO_INCOMPATIVEL', 'O conteúdo não é um arquivo de texto. Envie uma lista M3U, M3U8 ou JSON.');
  if (/^#EXT-X-(STREAM-INF|TARGETDURATION|MEDIA-SEQUENCE|PLAYLIST-TYPE|I-FRAME)/m.test(head)) {
    throw unprocessable('TRANSMISSAO_UNICA', 'Este endereço é uma transmissão de vídeo (HLS), não uma lista de conteúdos.');
  }
  if (/^[[{]/.test(head)) return 'json';
  if (/^\s*#EXT(M3U|INF)/im.test(head) || /^https?:\/\/\S+$/im.test(head.split('\n')[0].trim())) return 'm3u';
  if (/^<(!doctype|html|\?xml|head|body)/i.test(head)) {
    throw unprocessable('FORMATO_INCOMPATIVEL', 'O endereço ou arquivo contém uma página da web, não uma lista M3U, M3U8 ou JSON.');
  }
  throw unprocessable('FORMATO_INCOMPATIVEL', 'Formato não reconhecido. Use uma lista M3U, M3U8 ou JSON.');
}

// Listas antigas costumam vir em Latin-1: tenta UTF-8 estrito e só então usa windows-1252.
export function decodeText(buffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); } catch { return new TextDecoder('windows-1252').decode(buffer); }
}
