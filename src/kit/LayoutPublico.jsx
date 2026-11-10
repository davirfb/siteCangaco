import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Outlet, Link, useLocation } from 'react-router-dom'
import { useKit, iniciarScriptsKit } from './useKit.js'
import './pagina.css'

// Moldura das páginas públicas: liga o visual do kit e, no celular, a barra de ações
// (filha direta do body, como o kit espera: ele a mostra só depois que o botão do hero sai da tela).
export default function LayoutPublico() {
  const pronto = useKit()
  const { pathname, hash } = useLocation()

  // Cada página nova: roda os scripts do kit de novo e vai para o topo (ou para a seção do link)
  useEffect(() => {
    if (!pronto) return
    const alvo = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null
    if (alvo) alvo.scrollIntoView()
    else window.scrollTo(0, 0)
    iniciarScriptsKit().catch(err => console.warn('kit', err))
  }, [pronto, pathname, hash])

  if (!pronto) return null
  return (
    <>
      <Outlet />
      {createPortal(
        <nav className="actionbar" aria-label="Ações rápidas">
          <Link className="btn btn--primary" to="/produtos">Fazer pedido</Link>
        </nav>,
        document.body,
      )}
    </>
  )
}
