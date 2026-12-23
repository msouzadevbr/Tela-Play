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

// Links de lista levam usuário e senha na query ou no próprio caminho: só o servidor é mostrado, nem para o administrador vai o resto.
export function maskUrl(value) {
  const u = httpUrl(value);
  if (!u) return null;
  return `${u.protocol}//${u.host}/${u.pathname.length > 1 || u.search ? '•••' : ''}`;
}

// Usuário e senha usados no link da fonte (get.php?username=...&password=...).
const SECRET_PARAMS = ['username', 'user', 'password', 'pass', 'token'];
export function sourceSecrets(value) {
  const u = httpUrl(value);
  return u ? SECRET_PARAMS.map((k) => u.searchParams.get(k)).filter((v) => v && v.length >= 3) : [];
}

// Quando a fonte repete a credencial no endereço de cada título, trocar a senha mudaria todos os endereços, e Minha Lista e
// progresso se perderiam. A identidade desses títulos troca a credencial por "*" e fica presa à fonte.
export function stableKey(key, secrets, listId) {
  if (!secrets.length) return key;
  const u = new URL(key);
  let found = false;
  const hide = (v) => { let d = v; try { d = decodeURIComponent(v); } catch { /* mantém como veio */ } if (!secrets.includes(d)) return v; found = true; return '*'; };
  const path = u.pathname.split('/').map(hide).join('/');
  const query = u.search.slice(1).split('&').map((p) => { const i = p.indexOf('='); return i < 0 ? p : p.slice(0, i + 1) + hide(p.slice(i + 1)); }).join('&');
  return found ? `${listId}|${u.origin}${path}${query ? '?' + query : ''}` : key;
}
