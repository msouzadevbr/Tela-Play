// Aplica, em ordem, os arquivos .sql ainda não executados. Cada um roda em sua própria transação.
// Se o banco já tinha dados, uma cópia é guardada antes, ao lado do arquivo original.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

function backup(db, next) {
  if (db.memory) return;
  const copy = `${db.name}.antes-da-${next.slice(0, 3)}`;
  if (!fs.existsSync(copy)) db.prepare('VACUUM INTO ?').run(copy);
}

export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set(db.prepare('SELECT name FROM schema_migrations').pluck().all());
  const pending = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql') && !done.has(f)).sort();
  if (pending.length && done.size) backup(db, pending[0]);
  for (const name of pending) {
    db.transaction(() => {
      db.exec(fs.readFileSync(path.join(DIR, name), 'utf8'));
      db.prepare('INSERT INTO schema_migrations VALUES (?, ?)').run(name, new Date().toISOString());
    })();
  }
  return pending;
}
