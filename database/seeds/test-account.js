// Conta de teste. Os dados de acesso são públicos: estão no README.
// O backend a grava no banco ao iniciar (backend/src/services/testAccount.js) e a desliga em produção.
export const TEST_ACCOUNT = {
  id: 'conta-teste', name: 'Conta de Teste', email: 'teste@telaplay.test', password: 'TelaPlay@2026',
  profiles: [
    { id: 'conta-teste-adulto', name: 'Teste', color: '#e50914', kids: false, maxRating: '18', autoplay: true },
    { id: 'conta-teste-infantil', name: 'Infantil', color: '#22c55e', kids: true, maxRating: 'L', autoplay: true },
  ],
};
