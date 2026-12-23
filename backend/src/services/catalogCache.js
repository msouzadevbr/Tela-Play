// Memória das consultas do catálogo. Como ele é o mesmo para todos, uma resposta serve a qualquer cliente.
// Tudo é descartado quando o catálogo muda (importação, fonte ativada, desativada ou removida).
const MAX = 500;

export function createCatalogCache() {
  const boot = Date.now().toString(36);
  let n = 0;
  let map = new Map();
  return {
    // Muda junto com o catálogo; as telas abertas usam para saber quando recarregar.
    version: () => `${boot}.${n}`,
    clear() { n++; map = new Map(); },
    get(key, make) {
      const k = JSON.stringify(key);
      if (map.has(k)) { const v = map.get(k); map.delete(k); map.set(k, v); return v; } // o mais usado vai para o fim
      const v = make();
      map.set(k, v);
      if (map.size > MAX) map.delete(map.keys().next().value);
      return v;
    },
  };
}
