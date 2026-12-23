import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './env.js';

// Carrega o .env da raiz, se existir. Variáveis já definidas no sistema têm prioridade.
export function loadEnvFile() {
  const file = path.join(ROOT, '.env');
  if (fs.existsSync(file)) process.loadEnvFile(file);
}
