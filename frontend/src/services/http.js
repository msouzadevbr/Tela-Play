// Único ponto do frontend que faz requisições à API.
const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

// Capas e vídeos repassados pelo servidor chegam como "/media/...": aqui ganham o endereço da API.
const media = (key, v) => ((key === 'image' || key === 'src') && typeof v === 'string' && v.startsWith('/media/') ? BASE + v : v);

let profileId = null;
export const setRequestProfile = (id) => { profileId = id; };

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'SEM_CONEXAO', details } = {}) {
    super(message);
    this.userMessage = message; // texto pronto para a interface
    this.status = status; this.code = code; this.details = details;
  }
}

export async function api(path, { method = 'GET', body, query, signal, keepalive } = {}) {
  const qs = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')) : '';
  let res;
  try {
    res = await fetch(BASE + path + qs, {
      method, signal, keepalive, credentials: 'include',
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(profileId ? { 'X-Profile-Id': profileId } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError(navigator.onLine ? 'Não foi possível falar com o servidor. Tente novamente em instantes.' : 'Você está sem conexão com a internet.');
  }
  const json = await res.text().then((t) => JSON.parse(t, media)).catch(() => null);
  if (!res.ok || !json?.success) {
    const err = new ApiError(json?.message || 'O servidor não respondeu como esperado. Tente novamente.', { status: res.status, code: json?.error?.code || 'RESPOSTA_INVALIDA', details: json?.error?.details });
    if (err.code === 'NAO_AUTENTICADO') window.dispatchEvent(new Event('telaplay:sessao-expirada'));
    throw err;
  }
  return json;
}

export const data = async (...args) => (await api(...args)).data;
