import { useEffect, useRef } from 'react'

/**
 * Janela sobreposta padrão do painel: fundo escuro, fecha com Esc, clique fora ou ×.
 * - confirmarAoFechar: texto de confirmação, ou função que devolve o texto (ou nada, se não houver
 *   o que perder). Esc, clique fora e × perguntam antes de fechar: evita perder o que foi digitado.
 * - largura: classe Tailwind de largura máxima.
 * - semCabecalho: para janelas que desenham o próprio topo.
 */
export default function Modal({ titulo, onClose, children, largura = 'max-w-2xl', confirmarAoFechar, semCabecalho = false, zIndex = 'z-50' }) {
  // Guarda sempre a versão mais recente: o efeito abaixo não precisa rodar de novo a cada render
  const fecharRef = useRef(onClose)
  fecharRef.current = onClose
  const confirmarRef = useRef(confirmarAoFechar)
  confirmarRef.current = confirmarAoFechar

  function pedirParaFechar() {
    // Texto fixo, ou função que devolve o texto só quando há algo a perder (senão fecha direto)
    const c = confirmarRef.current
    const pergunta = typeof c === 'function' ? c() : c
    if (pergunta && !window.confirm(pergunta)) return
    fecharRef.current()
  }

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') pedirParaFechar() }
    document.addEventListener('keydown', onKey)
    const anterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = anterior }
  }, [])

  return (
    <div className={`fixed inset-0 ${zIndex} flex items-end sm:items-center justify-center bg-black/60`}
         onClick={e => { if (e.target === e.currentTarget) pedirParaFechar() }}>
      <div role="dialog" aria-modal="true" aria-label={typeof titulo === 'string' ? titulo : undefined}
           className={`bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full ${largura} max-h-[95vh] overflow-y-auto text-text-dark`}>
        {!semCabecalho && (
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 sticky top-0 bg-white z-10">
            <h3 className="text-lg font-bold text-text-dark">{titulo}</h3>
            <button onClick={pedirParaFechar} aria-label="Fechar"
                    className="text-gray-400 hover:text-primary transition-colors cursor-pointer bg-transparent border-none p-1">
              <i className="fas fa-times text-xl"></i>
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  )
}
