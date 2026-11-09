import { createContext, useContext, useEffect, useState } from 'react'
import { lerNumero } from '../../../shared/formato.js'

const CartContext = createContext(null)
const STORAGE_KEY = 'cangaco_carrinho'
const QTD_MAXIMA = 9999

// Quantidade inteira dentro dos limites (texto "2" vira 2; lixo vira null)
function lerQuantidade(v) {
  const n = Math.floor(lerNumero(v))
  return Number.isFinite(n) && n >= 1 ? Math.min(n, QTD_MAXIMA) : null
}

// Item salvo no navegador pode ter sido alterado à mão ou por versão antiga do site:
// só aceita o que tem id, preço numérico e quantidade válida
export function limparItem(i) {
  if (!i || typeof i !== 'object' || i.id == null) return null
  const preco = lerNumero(i.preco)
  const quantidade = lerQuantidade(i.quantidade)
  if (!Number.isFinite(preco) || preco < 0 || quantidade === null) return null
  const qtdMinima = lerQuantidade(i.qtdMinima) ?? 1
  return { ...i, preco, quantidade: Math.max(quantidade, qtdMinima), qtdMinima }
}

export function carregarItens() {
  try {
    const salvo = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return Array.isArray(salvo) ? salvo.map(limparItem).filter(Boolean) : []
  } catch {
    return []
  }
}

export function CartProvider({ children }) {
  const [itens, setItens]     = useState(carregarItens)
  const [aberto, setAberto]   = useState(false)

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(itens)) } catch { /* armazenamento cheio ou bloqueado */ }
  }, [itens])

  function adicionar(produto, quantidade = 1) {
    const qtd = lerQuantidade(quantidade)
    if (qtd === null) return
    setItens(prev => {
      const idx = prev.findIndex(i => i.id === produto.id)
      if (idx !== -1) {
        const next = [...prev]
        next[idx] = { ...next[idx], quantidade: Math.min(next[idx].quantidade + qtd, QTD_MAXIMA) }
        return next
      }
      const novo = limparItem({ ...produto, quantidade: qtd })
      return novo ? [...prev, novo] : prev
    })
    setAberto(true)
  }

  function remover(id) {
    setItens(prev => prev.filter(i => i.id !== id))
  }

  // O "−" para na quantidade mínima (atacado); para tirar o item, use a lixeira.
  // Itens comuns (mínimo 1) saem do carrinho ao chegar a zero.
  function alterarQtd(id, quantidade) {
    setItens(prev => {
      const item = prev.find(i => i.id === id)
      if (!item) return prev
      const min = item.qtdMinima ?? 1
      const qtd = Math.floor(Number(quantidade))
      if (!Number.isFinite(qtd)) return prev
      if (qtd < 1 && min <= 1) return prev.filter(i => i.id !== id)
      const nova = Math.min(Math.max(qtd, min), QTD_MAXIMA)
      return prev.map(i => i.id === id ? { ...i, quantidade: nova } : i)
    })
  }

  function limpar() { setItens([]) }

  const total = itens.reduce((acc, i) => acc + i.preco * i.quantidade, 0)
  const count = itens.reduce((acc, i) => acc + i.quantidade, 0)

  return (
    <CartContext.Provider value={{ itens, total, count, aberto, setAberto, adicionar, remover, alterarQtd, limpar }}>
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  return useContext(CartContext)
}
