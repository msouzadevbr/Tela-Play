import { HashRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext.jsx';
import { LoadError } from './components/Feedback.jsx';
import Layout from './components/Layout.jsx';
import { Login, Register, Recover } from './pages/Auth.jsx';
import Profiles from './pages/Profiles.jsx';
import Home from './pages/Home.jsx';
import { Category, Categories } from './pages/Browse.jsx';
import Details from './pages/Details.jsx';
import Player from './pages/Player.jsx';
import Search from './pages/Search.jsx';
import MyList from './pages/MyList.jsx';
import Admin, { Clients, Imports, SystemSettings } from './pages/Admin.jsx';
import { Sources, SourceDetails } from './pages/AdminSources.jsx';
import Settings from './pages/Settings.jsx';
import Help from './pages/Help.jsx';
import { Live, Downloads, Premium, NotFound } from './pages/Info.jsx';

// Proteção de rotas: exige conta e, depois, um perfil selecionado.
function RequireAuth() {
  const { user } = useApp();
  const loc = useLocation();
  return user ? <Outlet /> : <Navigate to="/entrar" replace state={{ from: loc }} />;
}
function RequireProfile() {
  const { profile } = useApp();
  return profile ? <Outlet /> : <Navigate to="/perfis" replace />;
}
// Só decide o que a tela mostra; quem protege os dados é o servidor.
function RequireAdmin() {
  const { user } = useApp();
  return user.role === 'admin' ? <Outlet /> : <NotFound />;
}
function GuestOnly() {
  const { user } = useApp();
  return user ? <Navigate to="/perfis" replace /> : <Outlet />;
}

function Routed() {
  const { ready, bootError, retryBoot } = useApp();
  if (bootError) return <div className="boot"><LoadError error={{ userMessage: bootError }} onRetry={retryBoot} /></div>;
  if (!ready) return <div className="boot"><img src="./logo-sm.png" alt="TelaPlay+" /></div>;
  return (
    <Routes>
      <Route element={<GuestOnly />}>
        <Route path="/entrar" element={<Login />} />
        <Route path="/cadastro" element={<Register />} />
      </Route>
      <Route path="/recuperar-senha" element={<Recover />} />
      <Route element={<RequireAuth />}>
        <Route path="/perfis" element={<Profiles />} />
        <Route element={<RequireProfile />}>
          <Route path="/assistir/:id" element={<Player />} />
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/ao-vivo" element={<Live />} />
            <Route path="/categorias" element={<Categories />} />
            <Route path="/categoria/:id" element={<Category />} />
            <Route path="/titulo/:id" element={<Details />} />
            <Route path="/buscar" element={<Search />} />
            <Route path="/minha-lista" element={<MyList />} />
            <Route element={<RequireAdmin />}>
              <Route path="/admin" element={<Admin />}>
                <Route index element={<Sources />} />
                <Route path="fontes/:id" element={<SourceDetails />} />
                <Route path="importacoes" element={<Imports />} />
                <Route path="clientes" element={<Clients />} />
                <Route path="configuracoes" element={<SystemSettings />} />
              </Route>
            </Route>
            <Route path="/downloads" element={<Downloads />} />
            <Route path="/premium" element={<Premium />} />
            <Route path="/configuracoes" element={<Settings />} />
            <Route path="/ajuda" element={<Help />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}

export default function App() {
  return <HashRouter><AppProvider><Routed /></AppProvider></HashRouter>;
}
