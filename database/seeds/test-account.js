// Contas de teste. Os dados de acesso são públicos: estão no README.
// O backend as grava no banco ao iniciar (backend/src/services/systemAccounts.js) e as desliga em produção.
export const TEST_ACCOUNT = {
  id: 'conta-teste', name: 'Conta de Teste', username: 'teste', email: 'teste@telaplay.test', password: 'TelaPlay@2026', role: 'client',
  profiles: [
    { id: 'conta-teste-adulto', name: 'Teste', color: '#e50914', kids: false, maxRating: '18', autoplay: true },
    { id: 'conta-teste-infantil', name: 'Infantil', color: '#22c55e', kids: true, maxRating: 'L', autoplay: true },
  ],
};
// Só funciona no próprio computador e enquanto ADMIN_USERNAME não for definido no .env.
export const TEST_ADMIN = {
  id: 'admin-teste', name: 'Administrador de Teste', username: 'admin.teste', email: 'admin@telaplay.test', password: 'AdminTelaPlay@2026', role: 'admin',
  profiles: [{ id: 'admin-teste-perfil', name: 'Admin', color: '#3b82f6', kids: false, maxRating: '18', autoplay: true }],
};
