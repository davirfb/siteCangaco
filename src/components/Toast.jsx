import { useCallback, useEffect, useRef, useState } from 'react'

const DURACAO_TOAST_MS = 3500

// Aviso rápido no rodapé ("Produto salvo!", erros). showToast é estável entre renders.
export function useToast() {
  const [toast, setToast] = useState({ visivel: false, msg: '', tipo: 'success' })
  const timer = useRef(null)

  const showToast = useCallback((msg, tipo = 'success') => {
    clearTimeout(timer.current)
    setToast({ visivel: true, msg, tipo })
    timer.current = setTimeout(() => setToast(t => ({ ...t, visivel: false })), DURACAO_TOAST_MS)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])

  return { toast, showToast }
}

export default function Toast({ msg, tipo, visivel }) {
  if (!visivel) return null
  return (
    <div role="status" aria-live="polite"
         className={`fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-6 py-3 rounded-xl shadow-xl text-white text-sm font-medium max-w-[calc(100vw-2rem)] ${tipo === 'error' ? 'bg-red-600' : 'bg-green-600'}`}>
      <i className={`fas ${tipo === 'error' ? 'fa-exclamation-circle' : 'fa-check-circle'}`}></i>
      <span>{msg}</span>
    </div>
  )
}
