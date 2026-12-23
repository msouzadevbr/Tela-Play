// Leitor de playlists M3U/M3U8 (formato IPTV: #EXTINF com atributos + endereço).
const ATTR = /([\w-]+)\s*=\s*(?:"([^"]*)"|([^\s",]+))/g;

// O nome vem depois da primeira vírgula fora de aspas.
function splitName(line) {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ',' && !quoted) return [line.slice(0, i), line.slice(i + 1)];
  }
  const i = line.lastIndexOf(','); // aspas malformadas
  return i < 0 ? [line, ''] : [line.slice(0, i), line.slice(i + 1)];
}

export function parseExtinf(line) {
  const [head, name] = splitName(line.slice(line.indexOf(':') + 1));
  const attrs = {};
  for (const m of head.matchAll(ATTR)) attrs[m[1].toLowerCase()] = m[2] ?? m[3];
  const duration = Number.parseFloat(head);
  return { name, attrs, duration: Number.isFinite(duration) ? duration : null };
}

function* lines(text) {
  let start = 0, n = 0;
  while (start < text.length) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    n++;
    const line = text.slice(start, end).trim();
    if (line) yield [n, line, end];
    start = end + 1;
  }
}

export function* parseM3u(text) {
  let info = null, group = null;
  const entry = (line, url) => {
    const a = info?.attrs || {};
    return {
      line, url, hasInfo: !!info,
      title: info?.name?.trim() || a['tvg-name'],
      group: a['group-title'] || group, genre: a.genre || a['tvg-genre'], attrs: info?.attrs,
      duration: info?.duration ?? null,
      externalId: a['tvg-id'], image: a['tvg-logo'] || a.logo, type: a['tvg-type'] || a.type,
      synopsis: a['tvg-description'] || a.description || a.plot, year: a.year || a['tvg-year'], language: a['tvg-language'] || a['audio-track'],
      country: a['tvg-country'], rating: a['parental-rating'] || a['age-rating'] || a['content-rating'],
      cast: a.cast, director: a.director,
    };
  };
  for (const [n, line, offset] of lines(text)) {
    if (line.startsWith('#')) {
      if (/^#EXTINF:/i.test(line)) {
        if (info) yield { ...entry(info.line, null), offset };
        info = { ...parseExtinf(line), line: n };
        group = null;
      } else if (/^#EXTGRP:/i.test(line)) group = line.slice(8).trim();
      continue; // demais diretivas não descrevem o conteúdo
    }
    yield { ...entry(info?.line ?? n, line), offset };
    info = null; group = null;
  }
  if (info) yield { ...entry(info.line, null), offset: text.length };
}
