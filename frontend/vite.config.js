import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// O .env fica na raiz do projeto e é compartilhado com o backend (só variáveis VITE_* chegam ao navegador).
const ROOT = fileURLToPath(new URL('..', import.meta.url));

// Em desenvolvimento, /api é repassado ao backend: para o navegador, tudo é uma origem só.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ROOT, '');
  // changeOrigin: false mantém o Host original; o backend o compara com a origem da página (proteção contra CSRF).
  const api = { target: `http://127.0.0.1:${process.env.PORT || env.PORT || 3333}`, changeOrigin: false };
  return {
    plugins: [react()],
    base: './',
    envDir: ROOT,
    server: { proxy: { '/api': api } },
    preview: { proxy: { '/api': api } },
  };
});
