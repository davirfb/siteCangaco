import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { criarFirestoreFalso } from './apoio/firestoreFalso.js'

// Testa o blingFetch de verdade, com a internet (fetch) simulada
const fs = criarFirestoreFalso()
vi.mock('../api/_lib/firebaseAdmin.js', () => ({ adminDb: fs.adminDb, adminAuth: {} }))

const { blingFetch } = await import('../api/_lib/bling.js')

const fetchOriginal = globalThis.fetch
beforeEach(async () => {
  fs.limpar()
  // Conexão com token ainda válido: não tenta renovar
  await fs.adminDb.collection('integracoes').doc('bling').set({ accessToken: 't', refreshToken: 'r', expiraEm: Date.now() + 3600_000 })
})
afterEach(() => { globalThis.fetch = fetchOriginal })

const resposta = (status, texto) => ({ ok: status < 400, status, text: async () => texto })

describe('blingFetch', () => {
  it('Bling devolve página HTML de erro → erro 502 claro (antes: "Unexpected token <")', async () => {
    globalThis.fetch = async () => resposta(502, '<html>Bad Gateway</html>')
    await expect(blingFetch('/pedidos/vendas/1')).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/fora do ar/) })
  })
  it('caminho com "../" é recusado antes de chamar o Bling', async () => {
    globalThis.fetch = vi.fn()
    await expect(blingFetch('/pedidos/vendas/1/../../contatos')).rejects.toMatchObject({ status: 400 })
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })
  it('caminho com "undefined" (id faltando) é recusado', async () => {
    globalThis.fetch = vi.fn()
    await expect(blingFetch('/pedidos/vendas/undefined/situacoes/9')).rejects.toMatchObject({ status: 400 })
  })
  it('erro do Bling vira mensagem "Bling: ..." com o status', async () => {
    globalThis.fetch = async () => resposta(400, JSON.stringify({ error: { description: 'Contato inválido' } }))
    await expect(blingFetch('/pedidos/vendas', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 400, message: 'Bling: Contato inválido' })
  })
  it('limite de requisições (429) repetido → 503 marcado como recusado (nada foi criado)', async () => {
    // Relógio falso: as esperas entre tentativas passam na hora (o teste levava 4 s)
    vi.useFakeTimers()
    try {
      globalThis.fetch = async () => resposta(429, '')
      const promessa = blingFetch('/produtos')
      const resultado = expect(promessa).rejects.toMatchObject({ status: 503, blingRecusou: true })
      await vi.runAllTimersAsync()
      await resultado
    } finally {
      vi.useRealTimers()
    }
  })
})
