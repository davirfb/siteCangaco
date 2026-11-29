import { useEffect, useState, lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import AvisoManutencao from './components/AvisoManutencao.jsx'
import ErroInesperado  from './components/ErroInesperado.jsx'
import { CartProvider } from './components/context/CartContext.jsx'
import Cart            from './components/Cart.jsx'
import Home            from './pages/Home.jsx'
import LayoutPublico   from './kit/LayoutPublico.jsx'
import Produtos        from './pages/Produtos.jsx'
import ProdutoDetalhe  from './pages/ProdutoDetalhe.jsx'
import Contato         from './pages/Contato.jsx'

// Mostra a faixa de manutenção quando qualquer parte do site avisa (evento "cangaco:manutencao")
function FaixaManutencao() {
  const [ativa, setAtiva] = useState(false)
  useEffect(() => {
    const ouvir = e => setAtiva(!!e.detail)
    window.addEventListener('cangaco:manutencao', ouvir)
    return () => window.removeEventListener('cangaco:manutencao', ouvir)
  }, [])
  return ativa ? <AvisoManutencao /> : null
}

// O painel só é baixado por quem abre /admin: o site público fica bem mais leve
const AdminLogin = lazy(() => import('./pages/admin/Login.jsx'))
const Dashboard  = lazy(() => import('./pages/admin/Dashboard.jsx'))
const Prospeccao = lazy(() => import('./pages/vendas/Mapa.jsx'))

function Carregando() {
  return (
    <div className="min-h-screen flex items-center justify-center text-primary">
      <i className="fas fa-spinner fa-spin text-3xl" aria-label="Carregando"></i>
    </div>
  )
}

export default function App() {
  return (
    <ErroInesperado>
      <CartProvider>
        <BrowserRouter>
          <FaixaManutencao />
          <Cart />
          <Suspense fallback={<Carregando />}>
            <Routes>
              {/* Páginas com o visual do kit de design (public/kit), ligado só aqui dentro */}
              <Route element={<LayoutPublico />}>
                <Route path="/"              element={<Home />} />
                <Route path="/produtos"      element={<Produtos />} />
                <Route path="/produtos/:id"  element={<ProdutoDetalhe />} />
                <Route path="/contato"       element={<Contato />} />
              </Route>
              <Route path="/admin"           element={<AdminLogin />} />
              <Route path="/admin/dashboard" element={<Dashboard />} />
              <Route path="/vendas"          element={<Prospeccao />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </CartProvider>
    </ErroInesperado>
  )
}
