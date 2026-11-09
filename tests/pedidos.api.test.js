import { describe, it, expect, beforeEach, vi } from 'vitest'
import { criarFirestoreFalso, criarAuthFalso, chamar } from './apoio/firestoreFalso.js'

// Firestore/Auth em memória e Bling simulado (sem internet)
const fs = criarFirestoreFalso()
const usuarios = {
  admin:        { email: 'empresacangaco@gmail.com', email_verified: true },
  naoVerificado: { email: 'empresacangaco@gmail.com', email_verified: false },
  estranho:     { email: 'alguem@gmail.com', email_verified: true },
}
vi.mock('../api/_lib/firebaseAdmin.js', () => ({ adminDb: fs.adminDb, adminAuth: criarAuthFalso(usuarios) }))

const bling = vi.hoisted(() => ({ chamadas: [], responder: null }))
vi.mock('../api/_lib/bling.js', async () => {
  const { HttpError } = await import('../api/_lib/auth.js')
  return {
    blingFetch: async (caminho, opcoes = {}) => {
      bling.chamadas.push({ caminho, ...opcoes })
      const r = await bling.responder?.(caminho, opcoes)
      if (r instanceof Error) throw r
      return r ?? { data: [] }
    },
    HttpError,
  }
})

const { default: handler } = await import('../api/pedidos.js')
const { HttpError } = await import('../api/_lib/auth.js')

const posts = caminho => bling.chamadas.filter(c => c.method === 'POST' && c.caminho === caminho)

function pedido(extra = {}) {
  return {
    chave: 'chave-teste-0001',
    cliente: { id: '123', nome: 'Mercado do João' },
    formaPagamentoId: '9',
    prazoDias: 0,
    dataEntrega: '2026-12-10',
    itens: [{ nome: 'Castanha', quantidade: 2, precoUnitario: 10.5, blingProdutoId: '555' }],
    ...extra,
  }
}
const criar = (p, extra = {}) => chamar(handler, { token: 'admin', body: { acao: 'criar', pedido: p, ...extra } })

beforeEach(() => {
  fs.limpar()
  bling.chamadas.length = 0
  let proximo = 1000
  bling.responder = (caminho, { method }) => {
    if (caminho === '/pedidos/vendas' && method === 'POST') return { data: { id: proximo++, numero: 77 } }
    return { data: [] }
  }
})

describe('acesso', () => {
  it('sem login → 401', async () => {
    const r = await chamar(handler, { body: { acao: 'criar' } })
    expect(r.statusCode).toBe(401)
  })
  it('e-mail de admin NÃO verificado → 403 (conta criada por terceiro com o e-mail do admin)', async () => {
    const r = await chamar(handler, { token: 'naoVerificado', body: { acao: 'criar', pedido: pedido() } })
    expect(r.statusCode).toBe(403)
    expect(posts('/pedidos/vendas')).toHaveLength(0)
  })
  it('conta fora da lista → 403', async () => {
    const r = await chamar(handler, { token: 'estranho', body: { acao: 'criar', pedido: pedido() } })
    expect(r.statusCode).toBe(403)
  })
})

describe('criar pedido', () => {
  it('caso feliz: envia ao Bling e guarda a cópia', async () => {
    const r = await criar(pedido())
    expect(r.statusCode).toBe(200)
    expect(r.corpo).toMatchObject({ id: '1000', numero: 77, total: 21 })
    const enviado = posts('/pedidos/vendas')[0].body
    expect(enviado.contato).toEqual({ id: 123 })
    expect(enviado.itens[0]).toMatchObject({ produto: { id: 555 }, quantidade: 2, valor: 10.5 })
    expect(fs.ler('pedidos', '1000')).toMatchObject({ chave: 'chave-teste-0001', total: 21 })
  })

  it.each([
    ['preço nulo', { precoUnitario: null }],
    ['preço vazio', { precoUnitario: '' }],
    ['preço negativo', { precoUnitario: -1 }],
    ['preço texto', { precoUnitario: 'abc' }],
    ['quantidade zero', { quantidade: 0 }],
    ['quantidade infinita', { quantidade: 'Infinity' }],
    ['quantidade vazia', { quantidade: '' }],
    ['vínculo Bling não numérico', { blingProdutoId: 'x9' }],
  ])('%s → 400 e nada vai ao Bling', async (_, item) => {
    const r = await criar(pedido({ itens: [{ nome: 'Castanha', quantidade: 2, precoUnitario: 10, blingProdutoId: '555', ...item }] }))
    expect(r.statusCode).toBe(400)
    expect(posts('/pedidos/vendas')).toHaveLength(0)
  })

  it.each([
    ['cliente com id não numérico', { cliente: { id: 'abc', nome: 'X' } }],
    ['data impossível', { dataEntrega: '2026-13-45' }],
    ['30 de fevereiro', { dataEntrega: '2026-02-30' }],
    ['sem data de entrega', { dataEntrega: '' }],
    ['prazo negativo', { prazoDias: -5 }],
    ['prazo com texto', { prazoDias: 'abc' }],
    ['sem forma de pagamento', { formaPagamentoId: '' }],
    ['sem chave (formulário antigo)', { chave: undefined }],
    ['chave curta', { chave: 'abc' }],
  ])('%s → 400', async (_, extra) => {
    const r = await criar(pedido(extra))
    expect(r.statusCode).toBe(400)
    expect(posts('/pedidos/vendas')).toHaveLength(0)
  })

  it('não guarda campos extras enviados pelo navegador', async () => {
    await criar(pedido({ itens: [{ nome: 'Castanha', quantidade: 1, precoUnitario: 5, blingProdutoId: '555', admin: true, __proto__x: 1 }] }))
    const item = fs.ler('pedidos', '1000').itens[0]
    expect(item).not.toHaveProperty('admin')
    expect(item).not.toHaveProperty('__proto__x')
  })

  it('clique duplo (mesma chave, um depois do outro) → só 1 pedido no Bling', async () => {
    const a = await criar(pedido())
    const b = await criar(pedido())
    expect(posts('/pedidos/vendas')).toHaveLength(1)
    expect(b.corpo).toMatchObject({ id: a.corpo.id, repetido: true })
  })

  it('duas abas ao mesmo tempo (mesma chave) → só 1 pedido no Bling; a outra recebe "em andamento"', async () => {
    let liberar
    const espera = new Promise(r => { liberar = r })
    bling.responder = async (caminho, { method }) => {
      if (caminho === '/pedidos/vendas' && method === 'POST') { await espera; return { data: { id: 1000, numero: 77 } } }
      return { data: [] }
    }
    const primeira = criar(pedido())
    await new Promise(r => setTimeout(r, 10))
    const segunda = await criar(pedido())
    liberar()
    expect((await primeira).statusCode).toBe(200)
    expect(segunda.statusCode).toBe(409)
    expect(segunda.corpo.emAndamento).toBe(true)
    expect(posts('/pedidos/vendas')).toHaveLength(1)
  })

  it('Bling recusou (400) → libera a chave e o reenvio funciona', async () => {
    let vez = 0
    bling.responder = (caminho, { method }) => {
      if (caminho === '/pedidos/vendas' && method === 'POST') {
        vez++
        if (vez === 1) return new HttpError(400, 'Bling: estoque insuficiente')
        return { data: { id: 2000, numero: 80 } }
      }
      return { data: [] }
    }
    expect((await criar(pedido())).statusCode).toBe(400)
    const r = await criar(pedido())
    expect(r.statusCode).toBe(200)
    expect(r.corpo.id).toBe('2000')
  })

  it('conexão caiu sem resposta do Bling → próximo envio pede conferência (incerto); com forcar cria', async () => {
    bling.responder = (caminho, { method }) => {
      if (caminho === '/pedidos/vendas' && method === 'POST') return new Error('socket hang up')
      return { data: [] }
    }
    expect((await criar(pedido())).statusCode).toBe(500)
    const r = await criar(pedido())
    expect(r.statusCode).toBe(409)
    expect(r.corpo.incerto).toBe(true)

    bling.responder = (caminho, { method }) => (caminho === '/pedidos/vendas' && method === 'POST' ? { data: { id: 3000, numero: 81 } } : { data: [] })
    const forcado = await criar(pedido(), { forcar: true })
    expect(forcado.statusCode).toBe(200)
    expect(forcado.corpo.id).toBe('3000')
  })

  it('dois "criar mesmo assim" ao mesmo tempo → só 1 pedido no Bling', async () => {
    bling.responder = (caminho, { method }) => (caminho === '/pedidos/vendas' && method === 'POST' ? new Error('socket hang up') : { data: [] })
    await criar(pedido())
    let liberar
    const espera = new Promise(r => { liberar = r })
    bling.chamadas.length = 0
    bling.responder = async (caminho, { method }) => {
      if (caminho === '/pedidos/vendas' && method === 'POST') { await espera; return { data: { id: 4000, numero: 90 } } }
      return { data: [] }
    }
    const primeira = criar(pedido(), { forcar: true })
    await new Promise(r => setTimeout(r, 10))
    const segunda = await criar(pedido(), { forcar: true })
    liberar()
    expect((await primeira).statusCode).toBe(200)
    expect(segunda.statusCode).toBe(409)
    expect(segunda.corpo.emAndamento).toBe(true)
    expect(posts('/pedidos/vendas')).toHaveLength(1)
  })

  it('"forçar" não passa por cima de um envio ainda em andamento', async () => {
    await fs.adminDb.collection('operacoes').doc('pedido-chave-teste-0001').set({ em: Date.now(), estado: 'andamento' })
    const r = await criar(pedido(), { forcar: true })
    expect(r.statusCode).toBe(409)
    expect(r.corpo.emAndamento).toBe(true)
    expect(posts('/pedidos/vendas')).toHaveLength(0)
  })

  it('orçamento com id inválido ("a/b/c") → 400', async () => {
    const r = await criar(pedido({ orcamentoId: 'a/b/c' }))
    expect(r.statusCode).toBe(400)
  })

  it('orçamento já convertido não vira outro pedido', async () => {
    await fs.adminDb.collection('orcamentos').doc('orc12345').set({ convertidoEm: '999', convertidoNumero: 50, total: 10 })
    const r = await criar(pedido({ orcamentoId: 'orc12345', chave: 'orcamento-orc12345' }))
    expect(r.corpo).toMatchObject({ id: '999', repetido: true })
    expect(posts('/pedidos/vendas')).toHaveLength(0)
  })

  it('Bling responde "ok" sem o id do pedido → erro e próximo envio pede conferência', async () => {
    bling.responder = (caminho, { method }) => (caminho === '/pedidos/vendas' && method === 'POST' ? { data: {} } : { data: [] })
    const r = await criar(pedido())
    expect(r.statusCode).toBe(502)
    expect(fs.dados.get('pedidos')?.has('undefined') ?? false).toBe(false)
    const de_novo = await criar(pedido())
    expect(de_novo.corpo.incerto).toBe(true)
  })

  it('erro interno inesperado não mostra detalhes técnicos ao usuário', async () => {
    bling.responder = () => new TypeError("Cannot read properties of undefined (reading 'x')")
    const r = await criar(pedido())
    expect(r.statusCode).toBe(500)
    expect(r.corpo.erro).not.toMatch(/Cannot read/)
  })
})

describe('nota fiscal', () => {
  beforeEach(async () => {
    await fs.adminDb.collection('pedidos').doc('1000').set({ numero: 77 })
  })

  it('duas chamadas ao mesmo tempo (fechou e reabriu a janela) → só 1 nota no Bling', async () => {
    let liberar
    const espera = new Promise(r => { liberar = r })
    bling.responder = async caminho => {
      if (caminho === '/pedidos/vendas/1000/gerar-nfe') { await espera; return { data: { idNotaFiscal: 50 } } }
      if (caminho === '/nfe/50') return { data: { numero: 1, situacao: 1 } }
      return { data: [] }
    }
    const gerar = () => chamar(handler, { token: 'admin', body: { acao: 'nota_gerar', id: '1000', tipo: 'nfe' } })
    const primeira = gerar()
    await new Promise(r => setTimeout(r, 10))
    const segunda = await gerar()
    liberar()
    expect((await primeira).statusCode).toBe(200)
    expect(segunda.statusCode).toBe(409)
    expect(bling.chamadas.filter(c => c.caminho.endsWith('/gerar-nfe'))).toHaveLength(1)
  })

  it('pedido com nota autorizada → 409, não gera outra', async () => {
    await fs.adminDb.collection('pedidos').doc('1000').set({ nota: { id: '9', tipo: 'nfe', situacao: 5 } })
    const r = await chamar(handler, { token: 'admin', body: { acao: 'nota_gerar', id: '1000', tipo: 'nfe' } })
    expect(r.statusCode).toBe(409)
  })

  it('tipo de nota inválido → 400', async () => {
    const r = await chamar(handler, { token: 'admin', body: { acao: 'nota_gerar', id: '1000', tipo: 'xyz' } })
    expect(r.statusCode).toBe(400)
  })
})

describe('outras ações', () => {
  it.each([
    ['situacao sem id', { acao: 'situacao', para: 'concluido' }],
    ['situacao com id "../contatos"', { acao: 'situacao', id: '1/../../contatos', para: 'concluido' }],
    ['detalhes com ids texto', { acao: 'detalhes', ids: '123' }],
    ['detalhes com id inválido', { acao: 'detalhes', ids: ['abc'] }],
    ['orcamento_excluir sem id', { acao: 'orcamento_excluir' }],
    ['ação inexistente', { acao: 'apagar_tudo' }],
  ])('%s → 400 e nada vai ao Bling', async (_, body) => {
    const r = await chamar(handler, { token: 'admin', body })
    expect(r.statusCode).toBe(400)
    expect(bling.chamadas).toHaveLength(0)
  })

  it('orçamento: reenviar com a mesma chave não duplica', async () => {
    const orc = { chave: 'orc-chave-0001', clienteNome: 'Fulano', itens: [{ nome: 'X', quantidade: 1, precoUnitario: 3 }] }
    await chamar(handler, { token: 'admin', body: { acao: 'orcamento_salvar', orcamento: orc } })
    await chamar(handler, { token: 'admin', body: { acao: 'orcamento_salvar', orcamento: orc } })
    expect(fs.dados.get('orcamentos').size).toBe(1)
  })
})
