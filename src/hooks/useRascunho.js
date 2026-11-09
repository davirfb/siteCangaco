import { useEffect, useState } from 'react'

// useState que fica salvo no navegador: ao fechar e reabrir a página, o valor volta.
// Use uma chave começando com "rascunho:" para poder limpar com limparRascunhos().
export function useRascunho(chave, inicial) {
  const [valor, setValor] = useState(() => {
    try {
      const salvo = localStorage.getItem(chave)
      return salvo !== null ? JSON.parse(salvo) : inicial
    } catch {
      return inicial
    }
  })

  useEffect(() => {
    try { localStorage.setItem(chave, JSON.stringify(valor)) } catch { /* armazenamento cheio ou bloqueado: o rascunho fica só na tela */ }
  }, [chave, valor])

  return [valor, setValor]
}

// Grava um rascunho de fora do formulário (ex.: abrir um pedido para edição).
// O formulário já aberto não relê sozinho: avise com avisarRascunhoTrocado().
export function gravarRascunho(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)) } catch { /* armazenamento cheio ou bloqueado */ }
}

// Lê um rascunho guardado (ou o valor padrão se não houver)
export function lerRascunho(chave, padrao = null) {
  try {
    const salvo = localStorage.getItem(chave)
    return salvo !== null ? JSON.parse(salvo) : padrao
  } catch { return padrao }
}

// O valor do formulário é diferente do original? (para perguntar antes de fechar)
export const mudou = (atual, original) => JSON.stringify(atual) !== JSON.stringify(original)

export const EVENTO_RASCUNHO_TROCADO = 'cangaco:rascunhoTrocado'
export function avisarRascunhoTrocado(prefixo) {
  window.dispatchEvent(new CustomEvent(EVENTO_RASCUNHO_TROCADO, { detail: prefixo }))
}

// Apaga todos os rascunhos cujas chaves começam com o prefixo.
export function limparRascunhos(prefixo) {
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith(prefixo))
      .forEach(k => localStorage.removeItem(k))
  } catch { /* armazenamento bloqueado: nada a apagar */ }
}
