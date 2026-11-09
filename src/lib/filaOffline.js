import { api } from './api.js'

// Fila de pedidos/orçamentos salvos sem internet. Fica no aparelho (localStorage)
// e é enviada ao servidor quando a conexão volta. Cada item tem uma chave única,
// então reenviar nunca duplica o pedido no Bling.

const CHAVE = 'fila:pedidos'

export function lerFila() {
  try {
    const fila = JSON.parse(localStorage.getItem(CHAVE))
    return Array.isArray(fila) ? fila.filter(i => i && i.id && i.corpo) : []
  } catch { return [] }
}

// Ao sair da conta: a fila não pode ser enviada depois em nome de outra pessoa
export function limparFila() {
  gravarFila([])
}

function gravarFila(fila) {
  try { localStorage.setItem(CHAVE, JSON.stringify(fila)) } catch { /* armazenamento cheio ou bloqueado */ }
  window.dispatchEvent(new CustomEvent('cangaco:fila', { detail: fila }))
}

// corpo: o mesmo enviado a /api/pedidos ({ acao: 'criar' | 'editar' | 'orcamento_salvar', ... })
export function enfileirar({ corpo, resumo }) {
  const id = corpo.pedido?.chave ?? corpo.orcamento?.chave ?? crypto.randomUUID()
  const fila = lerFila().filter(i => i.id !== id)
  fila.push({ id, corpo, resumo, criadoEm: Date.now(), erro: null })
  gravarFila(fila)
}

export function removerDaFila(id) {
  gravarFila(lerFila().filter(i => i.id !== id))
}

let processando = false

// Só uma aba envia a fila por vez (Web Locks). Navegador sem suporte: segue sem a trava
// entre abas; o servidor ainda impede pedido duplicado pela chave.
function comTravaEntreAbas(fn) {
  if (!navigator.locks?.request) return fn()
  return navigator.locks.request('cangaco:fila', { ifAvailable: true }, trava => (trava ? fn() : []))
}

// Envia o que estiver na fila. Para no primeiro sinal de falta de conexão/manutenção.
// Itens recusados pelo servidor (ex.: produto sem vínculo) ficam com o erro para correção.
export async function processarFila() {
  if (processando || !navigator.onLine) return []
  processando = true
  try {
    return await comTravaEntreAbas(enviarItens)
  } finally {
    processando = false
  }
}

async function enviarItens() {
  const enviados = []
  for (const item of lerFila()) {
    if (item.erro) continue
    try {
      const r = await api('/pedidos', { method: 'POST', body: item.corpo })
      removerDaFila(item.id)
      enviados.push({ item, r })
    } catch (err) {
      // Sem conexão, manutenção ou o mesmo pedido sendo enviado agora: tenta de novo mais tarde
      if (err.offline || err.manutencao || err.emAndamento) break
      const erro = err.incerto ? `${err.message} Use "Abrir / corrigir" para conferir e reenviar.` : err.message
      gravarFila(lerFila().map(i => i.id === item.id ? { ...i, erro, incerto: !!err.incerto } : i))
      window.dispatchEvent(new CustomEvent('cangaco:filaErro', { detail: { item, erro } }))
    }
  }
  if (enviados.length) window.dispatchEvent(new CustomEvent('cangaco:filaEnviada', { detail: enviados }))
  return enviados
}

// Tenta de novo um item que tinha dado erro
export function liberarParaReenvio(id) {
  gravarFila(lerFila().map(i => i.id === id ? { ...i, erro: null } : i))
}
