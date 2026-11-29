import { useState, useEffect, useCallback } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { visivelNoSite } from '../../../shared/regras.js'
import { useRascunho, limparRascunhos } from '../../hooks/useRascunho.js'
import { avisarManutencao } from '../../lib/api.js'
import { sairDaConta, perdasAoSair } from '../../lib/sessao.js'
import Toast, { useToast } from '../../components/Toast.jsx'
import SecaoClientes from './Clientes.jsx'
import SecaoCriarPedido from './CriarPedido.jsx'
import SecaoPedidos from './Pedidos.jsx'
import SecaoInicio from './Inicio.jsx'
import SecaoBling, { MSG_ERRO_BLING } from './SecaoBling.jsx'
import { SecaoCatalogo, SecaoSite, ErroCarga } from './SecaoCatalogo.jsx'
import { ModalProduto, ModalProdutoSite, ModalSlide, ModalConfirmar } from './ModaisCatalogo.jsx'
import StatusConexao from './StatusConexao.jsx'
import BotaoNotificacoes from './BotaoNotificacoes.jsx'
import { auth, db } from '../../lib/firebase.js'
import { onAuthStateChanged } from 'firebase/auth'
import { ehEmailAdmin } from '../../../shared/admins.js'
import { collection, getDocs, updateDoc, deleteDoc, doc, query, orderBy } from 'firebase/firestore'

// Lê uma coleção ordenada; se a ordenação falhar (documentos antigos sem o campo), lê sem ordem
async function lerColecao(nome, campoOrdem, direcao) {
  try {
    return (await getDocs(query(collection(db, nome), orderBy(campoOrdem, direcao)))).docs
  } catch (err) {
    console.warn(`${nome}: leitura ordenada falhou, lendo sem ordem`, err)
    return (await getDocs(collection(db, nome))).docs
  }
}

/* ── Dashboard ── */
export default function Dashboard() {
  const [activeSection, setActiveSection] = useRascunho('admin:secao', 'inicio')
  const [produtos,   setProdutos]   = useState([])
  const [slides,     setSlides]     = useState([])
  const [loading,    setLoading]    = useState(true)
  const [erroProdutos, setErroProdutos] = useState(false) // a lista não carregou (≠ catálogo vazio)
  const [userEmail,  setUserEmail]  = useState('')

  const [modalProduto,   setModalProduto]   = useRascunho('admin:modalProduto', null)
  const [modalSlide,     setModalSlide]     = useRascunho('admin:modalSlide', null)
  const [modalProdSite,  setModalProdSite]  = useRascunho('admin:modalProdSite', null)
  const [modalConfirmar, setModalConfirmar] = useState(null)

  const { toast, showToast } = useToast()
  const navigate = useNavigate()

  // Cota do Firestore esgotada → faixa de manutenção; demais erros → aviso comum
  const avisoFalha = useCallback((err, msg) => {
    if (err?.code === 'resource-exhausted' || err?.code === 'unavailable') {
      if (navigator.onLine) avisarManutencao(true)
    } else showToast(msg, 'error')
  }, [showToast])

  const carregarProdutos = useCallback(async () => {
    setLoading(true)
    try {
      setProdutos((await lerColecao('produtos', 'criadoEm', 'desc')).map(d => ({ id: d.id, ...d.data() })))
      setErroProdutos(false)
    } catch (err) { setErroProdutos(true); avisoFalha(err, 'Erro ao carregar produtos.') }
    finally { setLoading(false) }
  }, [avisoFalha])

  const carregarSlides = useCallback(async () => {
    try {
      setSlides((await lerColecao('slider', 'ordem', 'asc')).map(d => ({ id: d.id, ...d.data() })))
    } catch (err) { avisoFalha(err, 'Erro ao carregar slider.') }
  }, [avisoFalha])

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, user => {
      if (!user) { navigate('/admin', { replace: true }); return }
      // Conta fora da lista ou com e-mail não confirmado: volta para o login (que explica o motivo)
      if (!ehEmailAdmin(user.email) || !user.emailVerified) {
        const motivo = !ehEmailAdmin(user.email) ? 'sem-acesso' : 'confirmar-email'
        // Sai limpando tudo deste aparelho (fila, rascunhos, cópias locais), como no botão Sair
        sairDaConta().finally(() => window.location.replace(`/admin?motivo=${motivo}`))
        return
      }
      setUserEmail(user.email)
      carregarProdutos()
      carregarSlides()
    })
    return unsub
  }, [navigate, carregarProdutos, carregarSlides])

  // Manifesto próprio do painel: ao "instalar" no celular, o app abre direto no painel
  useEffect(() => {
    const link = document.querySelector('link[rel="manifest"]')
    if (!link) return
    const anterior = link.getAttribute('href')
    link.setAttribute('href', '/admin.webmanifest')
    return () => link.setAttribute('href', anterior)
  }, [])

  // Volta da autorização do Bling (/api/bling/callback → ?bling=conectado|erro)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const resultado = params.get('bling')
    if (!resultado) return
    setActiveSection('bling')
    if (resultado === 'conectado') showToast('Bling conectado com sucesso!')
    else {
      const motivo = params.get('motivo')
      showToast(Object.hasOwn(MSG_ERRO_BLING, motivo ?? '') ? MSG_ERRO_BLING[motivo] : MSG_ERRO_BLING.falha, 'error')
    }
    window.history.replaceState(null, '', window.location.pathname)
  }, [setActiveSection, showToast])

  function handleSavedProduto(produto) {
    setProdutos(prev => {
      const idx = prev.findIndex(p => p.id === produto.id)
      if (idx !== -1) { const next = [...prev]; next[idx] = produto; return next }
      return [produto, ...prev]
    })
    showToast(produto.criadoEm instanceof Date ? 'Produto adicionado!' : 'Produto atualizado!')
  }

  function handleSavedSlide(slide) {
    setSlides(prev => {
      const idx = prev.findIndex(s => s.id === slide.id)
      if (idx !== -1) { const next = [...prev]; next[idx] = slide; return next }
      return [...prev, slide].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
    })
    showToast(slide.criadoEm instanceof Date ? 'Imagem adicionada!' : 'Imagem atualizada!')
  }

  async function handleExcluir() {
    const { id, colecao } = modalConfirmar
    setModalConfirmar(null)
    try {
      await deleteDoc(doc(db, colecao, id))
      if      (colecao === 'produtos') setProdutos(prev => prev.filter(p => p.id !== id))
      else if (colecao === 'slider')   setSlides(prev => prev.filter(s => s.id !== id))
      showToast('Item excluído.')
    } catch (err) { avisoFalha(err, 'Erro ao excluir. Verifique a internet e tente de novo.') }
  }

  // Modais guardam só o id (ou 'novo'), para reabrirem ao recarregar a página
  const produtoEditando = produtos.find(p => p.id === modalProduto)
  const produtoNoSite   = produtos.find(p => p.id === modalProdSite)
  const slideEditando   = slides.find(s => s.id === modalSlide)

  async function toggleNoSite(p) {
    const exibirNoSite = !visivelNoSite(p)
    try {
      await updateDoc(doc(db, 'produtos', p.id), { exibirNoSite })
      setProdutos(prev => prev.map(x => x.id === p.id ? { ...x, exibirNoSite } : x))
      showToast(exibirNoSite ? 'Produto exibido no site.' : 'Produto removido do site.')
    } catch (err) { avisoFalha(err, 'Erro ao atualizar o site.') }
  }

  const navItems = [
    { id: 'inicio',   icon: 'fa-home',     label: 'Início' },
    { id: 'listaPedidos', icon: 'fa-clipboard-list', label: 'Pedidos' },
    { id: 'pedidos',  icon: 'fa-cart-plus', label: 'Criar Pedido' },
    { id: 'catalogo', icon: 'fa-box',      label: 'Catálogo' },
    { id: 'clientes', icon: 'fa-users',    label: 'Clientes' },
    { id: 'site',     icon: 'fa-globe',    label: 'Site'     },
    { id: 'bling',    icon: 'fa-plug',     label: 'Bling'    },
  ]
  // No celular: estes ficam na barra de baixo; o resto vai para o menu ☰
  const navPrincipais = ['inicio', 'listaPedidos', 'pedidos']
  const [menuAberto, setMenuAberto] = useState(false)

  async function sair() {
    const perdas = perdasAoSair()
    if (perdas.length && !window.confirm(`Ao sair, serão apagados deste aparelho:\n• ${perdas.join('\n• ')}\n\nSair mesmo assim?`)) return
    await sairDaConta()
    // Recarrega a página: o Firestore foi encerrado e precisa começar do zero no próximo login
    window.location.replace('/admin')
  }

  return (
    <div className="min-h-screen bg-gray-50">

      {/* Header */}
      <header className="bg-dark-brown text-white px-4 py-3 flex items-center justify-between shadow-md sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <img src="/img/logocangaco.svg" alt="Cangaço" className="h-8" />
          <span className="font-semibold text-sm hidden sm:block">Painel Administrativo</span>
        </div>
        <div className="flex items-center gap-2">
          <StatusConexao showToast={showToast} irPara={setActiveSection} />
          <BotaoNotificacoes showToast={showToast} />
          <span className="text-xs text-white/60 hidden lg:block truncate max-w-50">{userEmail}</span>
          <Link to="/" target="_blank" rel="noopener noreferrer"
                className="hidden sm:flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-xs transition-colors text-white">
            <i className="fas fa-external-link-alt text-xs"></i> Ver Site
          </Link>
          <button onClick={sair}
                  className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-sm transition-colors cursor-pointer border-none text-white">
            <i className="fas fa-sign-out-alt text-xs"></i>
            <span className="hidden sm:inline text-xs">Sair</span>
          </button>
        </div>
      </header>

      <div className="flex">
        {/* Sidebar — desktop */}
        <aside className="hidden md:flex flex-col w-52 bg-white shadow-md min-h-[calc(100vh-56px)] shrink-0">
          <nav className="py-4">
            {navItems.map(item => (
              <button key={item.id} onClick={() => setActiveSection(item.id)}
                      className={`w-full flex items-center gap-3 px-5 py-3 transition-colors cursor-pointer border-none bg-transparent text-left ${activeSection === item.id ? 'text-primary font-semibold bg-orange-50 border-r-4 border-primary' : 'text-text-dark hover:text-primary hover:bg-gray-50'}`}>
                <i className={`fas ${item.icon} w-5 text-center`}></i>
                <span>{item.label}</span>
              </button>
            ))}
            <Link to="/vendas" className="flex items-center gap-3 px-5 py-3 text-text-dark hover:text-primary hover:bg-gray-50 transition-colors">
              <i className="fas fa-map-marked-alt w-5 text-center"></i>
              <span>Prospecção</span>
            </Link>
            <Link to="/" target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-3 px-5 py-3 text-text-dark hover:text-primary hover:bg-gray-50 transition-colors">
              <i className="fas fa-external-link-alt w-5 text-center"></i>
              <span>Ver Site</span>
            </Link>
          </nav>
        </aside>

        {/* Main */}
        <main className="flex-1 p-4 md:p-6 min-w-0 pb-24 md:pb-6">

          {activeSection === 'catalogo' && (
            <SecaoCatalogo produtos={produtos} carregando={loading} erroCarga={erroProdutos} recarregar={carregarProdutos}
                           setModalProduto={setModalProduto} setModalConfirmar={setModalConfirmar} />
          )}

          {/* ── Criar Pedido ── */}
          {activeSection === 'pedidos' && (
            <>
              <div className="mb-5">
                <h2 className="text-xl font-bold text-text-dark">Criar Pedido</h2>
                <p className="text-sm text-gray-400 mt-0.5">Monte o pedido: salve como orçamento ou crie direto no Bling</p>
              </div>
              {erroProdutos && produtos.length === 0
                ? <ErroCarga recarregar={carregarProdutos} />
                : produtos.length === 0 && !loading
                ? (
                  <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-3">
                    <i className="fas fa-box-open text-5xl"></i>
                    <p>Cadastre produtos antes de criar um pedido.</p>
                    <button onClick={() => setActiveSection('catalogo')}
                            className="bg-primary text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-dark-brown transition-colors cursor-pointer border-none">
                      Ir para Catálogo
                    </button>
                  </div>
                )
                : <SecaoCriarPedido produtos={produtos} showToast={showToast} />
              }
            </>
          )}

          {/* ── Início ── */}
          {activeSection === 'inicio' && <SecaoInicio showToast={showToast} irPara={setActiveSection} />}

          {/* ── Pedidos (lista) ── */}
          {activeSection === 'listaPedidos' && <SecaoPedidos showToast={showToast} irPara={setActiveSection} produtos={produtos} />}

          {/* ── Clientes ── */}
          {activeSection === 'clientes' && <SecaoClientes showToast={showToast} />}

          {/* ── Bling ── */}
          {activeSection === 'bling' && <SecaoBling showToast={showToast} />}

          {activeSection === 'site' && (
            <SecaoSite produtos={produtos} carregando={loading} erroCarga={erroProdutos} recarregar={carregarProdutos} slides={slides} toggleNoSite={toggleNoSite}
                       setModalProdSite={setModalProdSite} setModalSlide={setModalSlide} setModalConfirmar={setModalConfirmar} />
          )}
        </main>
      </div>

      {/* Bottom nav — mobile */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 flex md:hidden z-40 shadow-lg">
        {navItems.filter(item => navPrincipais.includes(item.id)).map(item => (
          <button key={item.id} onClick={() => { setActiveSection(item.id); setMenuAberto(false) }}
                  className={`flex-1 flex flex-col items-center py-3 gap-1 transition-colors cursor-pointer border-none ${activeSection === item.id ? 'text-primary bg-orange-50/60' : 'text-gray-500 bg-transparent'}`}>
            <i className={`fas ${item.icon} text-xl`}></i>
            <span className="text-[10px] font-medium whitespace-nowrap">{item.label}</span>
          </button>
        ))}
        <button onClick={() => setMenuAberto(a => !a)}
                className={`flex-1 flex flex-col items-center py-3 gap-1 transition-colors cursor-pointer border-none ${menuAberto || !navPrincipais.includes(activeSection) ? 'text-primary bg-orange-50/60' : 'text-gray-500 bg-transparent'}`}>
          <i className={`fas ${menuAberto ? 'fa-times' : 'fa-bars'} text-xl`}></i>
          <span className="text-[10px] font-medium">Menu</span>
        </button>
      </nav>

      {/* Menu ☰ — mobile */}
      {menuAberto && (
        <div className="fixed inset-0 z-30 md:hidden bg-black/40" onClick={() => setMenuAberto(false)}>
          <div className="absolute right-2 bottom-[72px] w-56 bg-white rounded-2xl shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            {navItems.filter(item => !navPrincipais.includes(item.id)).map(item => (
              <button key={item.id} onClick={() => { setActiveSection(item.id); setMenuAberto(false) }}
                      className={`w-full flex items-center gap-3 px-4 py-3.5 text-left cursor-pointer border-none border-b border-gray-100 ${activeSection === item.id ? 'text-primary bg-orange-50 font-semibold' : 'text-text-dark bg-white'}`}>
                <i className={`fas ${item.icon} w-5 text-center`}></i>{item.label}
              </button>
            ))}
            <Link to="/vendas" className="w-full flex items-center gap-3 px-4 py-3.5 border-b border-gray-100 text-text-dark bg-white">
              <i className="fas fa-map-marked-alt w-5 text-center"></i>Prospecção
            </Link>
            <button onClick={sair} className="w-full flex items-center gap-3 px-4 py-3.5 text-left cursor-pointer border-none bg-white text-red-500">
              <i className="fas fa-sign-out-alt w-5 text-center"></i>Sair
            </button>
          </div>
        </div>
      )}

      {/* Modais */}
      {(modalProduto === 'novo' || produtoEditando) && (
        <ModalProduto
          produto={produtoEditando ?? null}
          onClose={() => { limparRascunhos('rascunho:produto:'); setModalProduto(null) }}
          onSaved={handleSavedProduto}
        />
      )}
      {produtoNoSite && (
        <ModalProdutoSite
          produto={produtoNoSite}
          onClose={() => { limparRascunhos('rascunho:site:'); setModalProdSite(null) }}
          onSaved={p => {
            setProdutos(prev => prev.map(x => x.id === p.id ? p : x))
            showToast('Produto atualizado!')
          }}
        />
      )}
      {(modalSlide === 'novo' || slideEditando) && (
        <ModalSlide
          slide={slideEditando ?? null}
          onClose={() => { limparRascunhos('rascunho:slide:'); setModalSlide(null) }}
          onSaved={handleSavedSlide}
        />
      )}
      {modalConfirmar && (
        <ModalConfirmar
          titulo={modalConfirmar.titulo}
          onConfirm={handleExcluir}
          onClose={() => setModalConfirmar(null)}
        />
      )}

      <Toast msg={toast.msg} tipo={toast.tipo} visivel={toast.visivel} />
    </div>
  )
}
