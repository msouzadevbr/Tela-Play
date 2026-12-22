// Endereços de mídia vindos de listas: só http(s).
export function httpUrl(value) {
  if (typeof value !== 'string' || value.length > 4000) return null;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch { return null; }
}

// Chave de identidade: a mesma mídia não entra duas vezes por diferenças de caixa no host ou de #fragmento.
export function urlKey(u) {
  const c = new URL(u.href);
  c.hash = '';
  return c.href;
}

// Links de lista costumam levar usuário e senha na query: mostramos só o suficiente para reconhecer.
export function maskUrl(value) {
  const u = httpUrl(value);
  if (!u) return null;
  return `${u.protocol}//${u.host}${u.pathname}${u.search ? '?•••' : ''}`;
}
