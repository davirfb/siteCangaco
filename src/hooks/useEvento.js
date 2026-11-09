import { useCallback, useLayoutEffect, useRef } from 'react'

// Função estável (a mesma em todo render) que sempre chama a versão mais recente de fn.
// Serve para efeitos que rodam uma vez ao abrir a tela mas usam funções do componente,
// sem rodar o efeito de novo a cada render e sem usar valores antigos.
export function useEvento(fn) {
  const atual = useRef(fn)
  useLayoutEffect(() => { atual.current = fn })
  return useCallback((...args) => atual.current(...args), [])
}
