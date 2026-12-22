// Base de conhecimento da Central de Ajuda.
// Descreve SOMENTE o que existe nesta versão do app. Atualize junto com as funcionalidades.
export const HELP_CATEGORIES = [
  { id: 'conta', label: 'Conta e acesso', icon: 'user' },
  { id: 'reproducao', label: 'Reprodução', icon: 'play' },
  { id: 'aovivo', label: 'TV ao vivo', icon: 'live' },
  { id: 'app', label: 'Aplicativo', icon: 'grid' },
  { id: 'assinatura', label: 'Assinatura e pagamentos', icon: 'crown' },
  { id: 'outros', label: 'Outros', icon: 'chat' },
];

export const FAQ = [
  { id: 'senha', cat: 'conta', q: 'Como alterar minha senha?', a: ['Abra Configurações > Conta.', 'Em "Alterar senha", digite a senha atual e a nova (mínimo de 8 caracteres).', 'Toque em "Salvar nova senha".'] },
  { id: 'esqueci', cat: 'conta', q: 'Esqueci minha senha. E agora?', a: ['A recuperação por e-mail ainda não está ativa nesta versão.', 'Use "Falar com o suporte" para pedir ajuda com o acesso.'] },
  { id: 'perfil', cat: 'conta', q: 'Como criar outro perfil?', a: ['Abra o menu do avatar e escolha "Trocar perfil".', 'Toque em "Adicionar perfil", defina nome e cor.', 'Marque "Perfil infantil" para limitar o catálogo à classificação Livre.'] },
  { id: 'lista', cat: 'app', q: 'Como adicionar um filme à Minha Lista?', a: ['Toque em "+ Minha Lista" no banner, na página do título ou no botão que aparece ao passar o cursor sobre o card.', 'Para remover, toque de novo no mesmo botão.', 'Cada perfil tem a sua própria lista.'] },
  { id: 'continuar', cat: 'reproducao', q: 'Como continuar assistindo de onde parei?', a: ['O progresso é salvo automaticamente enquanto você assiste.', 'Na tela inicial, use a fileira "Continuar assistindo".', 'Para tirar um título da fileira, use o "×" no card.'] },
  { id: 'legendas', cat: 'reproducao', q: 'Como alterar legendas?', a: ['No player, abra o menu de configurações (engrenagem).', 'As opções aparecem quando o título tem legendas disponíveis.', 'Os títulos atuais do catálogo não trazem faixas de legenda.'] },
  { id: 'qualidade', cat: 'reproducao', q: 'Como mudar a qualidade?', a: ['A troca de qualidade aparece no menu do player quando o título oferece mais de uma versão.', 'Os títulos atuais são servidos em uma única versão HD, então o ajuste é automático pela sua conexão.'] },
  { id: 'nao-reproduz', cat: 'reproducao', q: 'O vídeo não reproduz ou trava. O que fazer?', a: ['Confira sua conexão com a internet.', 'Use "Tentar novamente" na mensagem de erro do player.', 'Recarregue a página ou feche e abra o app.', 'Se continuar, fale com o suporte informando o título e o horário.'] },
  { id: 'audio', cat: 'reproducao', q: 'Estou sem som.', a: ['Verifique se o ícone de volume do player não está mudo (atalho M no teclado).', 'Confira o volume do dispositivo.', 'Em navegadores, verifique se a aba não está silenciada.'] },
  { id: 'atalhos', cat: 'reproducao', q: 'Quais são os atalhos do player no teclado?', a: ['Espaço ou K: reproduzir/pausar.', 'Setas ← e →: voltar/avançar 10 segundos.', 'Setas ↑ e ↓: volume.', 'M: mudo. F: tela cheia. Esc: sair da tela cheia.'] },
  { id: 'aovivo', cat: 'aovivo', q: 'Como acessar a TV ao vivo?', a: ['A seção Ao Vivo já está no menu, mas os canais só aparecem após a integração com fontes de transmissão autorizadas.', 'Nenhum canal é exibido até essa integração ficar pronta.'] },
  { id: 'dispositivo', cat: 'app', q: 'Como utilizar outro dispositivo?', a: ['Entre com o mesmo e-mail e senha.', 'Nesta versão, Minha Lista e progresso ficam salvos no dispositivo; a sincronização entre aparelhos depende do backend (próxima fase).'] },
  { id: 'sessoes', cat: 'conta', q: 'Como encerrar sessões em outros dispositivos?', a: ['Abra Configurações > Conta > Sessões.', 'Toque em "Encerrar outras sessões".'] },
  { id: 'planos', cat: 'assinatura', q: 'Quais são os planos?', a: ['Planos e pagamentos ainda não estão configurados nesta versão.', 'Nenhuma cobrança é feita pelo app.'] },
  { id: 'contato', cat: 'outros', q: 'Como entrar em contato com o suporte?', a: ['Abra Ajuda e Suporte > Falar com o suporte.', 'Escolha a categoria, descreva o problema e envie.', 'Você recebe um número de protocolo para acompanhar.'] },
];

// Ajuda contextual: quais perguntas mostrar em cada tela.
export const CONTEXT_HELP = {
  player: { title: 'Ajuda com a reprodução', ids: ['nao-reproduz', 'audio', 'legendas', 'qualidade', 'atalhos'] },
  login: { title: 'Ajuda com acesso', ids: ['esqueci', 'senha', 'dispositivo'] },
  aovivo: { title: 'TV ao vivo', ids: ['aovivo'] },
  settings: { title: 'Conta e preferências', ids: ['senha', 'perfil', 'sessoes'] },
  premium: { title: 'Assinatura', ids: ['planos'] },
};
