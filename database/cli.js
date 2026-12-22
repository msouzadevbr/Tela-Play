// npm run db:migrate — cria ou atualiza o banco sem iniciar o servidor.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolveDatabaseFile } from './config.js';
import { openDatabase } from './connection.js';
import { migrate } from './migrate.js';

const env = fileURLToPath(new URL('../.env', import.meta.url));
if (fs.existsSync(env)) process.loadEnvFile(env);

const file = resolveDatabaseFile(process.env.DATABASE_FILE);
const db = openDatabase(file);
const applied = migrate(db);
console.log(applied.length ? `Migrations aplicadas: ${applied.join(', ')}` : 'O banco já está atualizado.');
console.log(`Arquivo: ${file}`);
db.close();
