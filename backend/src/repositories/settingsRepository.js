// Configurações do sistema, em pares chave/valor.
export function settingsRepository(db) {
  const get = db.prepare('SELECT value FROM app_settings WHERE key = ?').pluck();
  const set = db.prepare('INSERT INTO app_settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
  return { get: (key) => get.get(key), set: (key, value) => set.run(key, String(value)) };
}
