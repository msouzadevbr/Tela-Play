// Onde fica o arquivo do banco. Caminhos relativos partem da raiz do projeto.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_FILE = './database/data/telaplay.db';
export const resolveDatabaseFile = (value) => (value === ':memory:' ? value : path.resolve(ROOT, value || DEFAULT_FILE));
