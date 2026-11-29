import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createHmac } from 'node:crypto'
import { Readable } from 'node:stream'
import { criarFirestoreFalso, criarAuthFalso, chamar } from './apoio/firestoreFalso.js'

const fs = criarFirestoreFalso()
const usuarios = { admin: { email: 'empresacangaco@gmail.com', email_verified: true } }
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
    lerConexao: async () => null,
    renovar: async () => ({}),
    HttpError,
  }
})

const { default: clientes } = await import('../api/clientes.js')
const { default: cron } = await import('../api/cron/bling-renovar.js')
const { default: webhook } = await import('../api/bling/webhook.js')
const { default: notificacoes } = await import('../api/notificacoes.js')

const ambiente = { ...process.env }
beforeEach(() => {
  fs.limpar()
  bling.chamadas.length = 0
  let proximo = 500
  bling.responder = (caminho, { method }) => {
    if (caminho === '/contatos' && method === 'POST') return { data: { id: proximo++ } }
    if (/^\/contatos\/\d+$/.test(caminho)) return { data: { id: caminho.split('/')[2], nome: 'X' } }
    return { data: [] }
  }
})
afterEach(() => { process.env = { ...ambiente } })

const salvarCliente = (cliente, extra = {}) => chamar(clientes, { token: 'admin', body: { acao: 'salvar', cliente, ...extra } })
const postsContato = () => bling.chamadas.filter(c => c.method === 'POST' && c.caminho === '/contatos')

describe('clientes', () => {
  it('CPF válido sem tipo → pessoa física (F)', async () => {
    const r = await salvarCliente({ nome: 'Maria', numeroDocumento: '529.982.247-25', chave: 'cli-0000001' })
    expect(r.statusCode).toBe(200)
    expect(postsContato()[0].body).toMatchObject({ tipo: 'F', numeroDocumento: '52998224725' })
  })
  it('CNPJ válido → pessoa jurídica (J), mesmo se o formulário disser F', async () => {
    await salvarCliente({ nome: 'Mercado', tipo: 'F', numeroDocumento: '11.222.333/0001-81', chave: 'cli-0000002' })
    expect(postsContato()[0].body.tipo).toBe('J')
  })
  it('CPF com dígito errado → 400', async () => {
    const r = await salvarCliente({ nome: 'Maria', numeroDocumento: '529.982.247-26', chave: 'cli-0000003' })
    expect(r.statusCode).toBe(400)
    expect(postsContato()).toHaveLength(0)
  })
  it('nome numérico → 400 (antes dava 500 "trim is not a function")', async () => {
    const r = await salvarCliente({ nome: 123, chave: 'cli-0000004' })
    expect(r.statusCode).toBe(400)
  })
  it('clique duplo no cadastro (mesma chave) → só 1 contato no Bling', async () => {
    await salvarCliente({ nome: 'Maria', chave: 'cli-0000005' })
    await salvarCliente({ nome: 'Maria', chave: 'cli-0000005' })
    expect(postsContato()).toHaveLength(1)
  })
  it('id com "../" → 400 e nada vai ao Bling', async () => {
    const r = await chamar(clientes, { token: 'admin', method: 'GET', query: { id: '1/../../pedidos' } })
    expect(r.statusCode).toBe(400)
    expect(bling.chamadas).toHaveLength(0)
  })
  it('documento com letras ("abc") → 400 (não vira cliente sem documento)', async () => {
    const r = await salvarCliente({ nome: 'Maria', numeroDocumento: 'abc', chave: 'cli-0000006' })
    expect(r.statusCode).toBe(400)
    expect(postsContato()).toHaveLength(0)
  })
  it('editar cliente sem mandar tipo nem documento mantém o tipo do Bling (F)', async () => {
    bling.responder = (caminho, { method }) => (/^\/contatos\/\d+$/.test(caminho) && !method ? { data: { id: '500', nome: 'Maria', tipo: 'F' } } : { data: [] })
    await salvarCliente({ id: '500', nome: 'Maria Silva' })
    const put = bling.chamadas.find(c => c.method === 'PUT')
    expect(put.body.tipo).toBe('F')
  })
  it('CPF já cadastrado → 409 avisando; com permissão, cadastra', async () => {
    await fs.adminDb.collection('clientes').doc('77').set({ nome: 'Mercado Antigo', numeroDocumento: '52998224725' })
    const r = await salvarCliente({ nome: 'Outro', numeroDocumento: '529.982.247-25', chave: 'cli-0000007' })
    expect(r.statusCode).toBe(409)
    expect(r.corpo).toMatchObject({ documentoRepetido: true, clienteExistenteId: '77' })
    expect(r.corpo.erro).toMatch(/Mercado Antigo/)
    const ok = await salvarCliente({ nome: 'Outro', numeroDocumento: '529.982.247-25', chave: 'cli-0000007', permitirDocumentoRepetido: true })
    expect(ok.statusCode).toBe(200)
    expect(postsContato()).toHaveLength(1)
  })
  it('reenvio de um cadastro que já deu certo devolve o mesmo cliente (sem acusar CPF repetido)', async () => {
    const primeiro = await salvarCliente({ nome: 'Maria', numeroDocumento: '529.982.247-25', chave: 'cli-0000008' })
    await fs.adminDb.collection('clientes').doc(String(primeiro.corpo.id)).set({ nome: 'Maria', numeroDocumento: '52998224725' }, { merge: true })
    const reenvio = await salvarCliente({ nome: 'Maria', numeroDocumento: '529.982.247-25', chave: 'cli-0000008' })
    expect(reenvio.statusCode).toBe(200)
    expect(String(reenvio.corpo.id)).toBe(String(primeiro.corpo.id))
    expect(postsContato()).toHaveLength(1)
  })
  it('ficha do cliente: com o Bling fora do ar, devolve a última cópia do Firestore', async () => {
    const { HttpError } = await import('../api/_lib/auth.js')
    bling.responder = () => ({ data: { id: '600', nome: 'Mercado Bom', ie: '123', endereco: { geral: { municipio: 'Recife' } } } })
    const ok = await chamar(clientes, { token: 'admin', method: 'GET', query: { id: '600' } })
    expect(ok.corpo.offline).toBeUndefined()

    bling.responder = () => new HttpError(502, 'Bling fora do ar')
    const r = await chamar(clientes, { token: 'admin', method: 'GET', query: { id: '600' } })
    expect(r.statusCode).toBe(200)
    expect(r.corpo).toMatchObject({ id: '600', nome: 'Mercado Bom', ie: '123', offline: true, endereco: { geral: { municipio: 'Recife' } } })

    // Sem cópia guardada, o erro do Bling continua aparecendo
    const semCopia = await chamar(clientes, { token: 'admin', method: 'GET', query: { id: '601' } })
    expect(semCopia.statusCode).toBe(502)
    // Cliente que não existe no Bling (404) não volta da cópia
    bling.responder = () => new HttpError(404, 'não encontrado')
    expect((await chamar(clientes, { token: 'admin', method: 'GET', query: { id: '600' } })).statusCode).toBe(404)
    // A lista não carrega a ficha inteira
    const lista = await chamar(clientes, { token: 'admin', method: 'GET', query: {} })
    expect(lista.corpo.clientes.find(c => c.id === '600').ficha).toBeUndefined()
  })
  it('grupo com cliente de id inválido → 400', async () => {
    const r = await chamar(clientes, { token: 'admin', body: { acao: 'grupo_salvar', grupo: { nome: 'Rede', clienteIds: ['abc'] } } })
    expect(r.statusCode).toBe(400)
  })
})

describe('rotina diária (cron)', () => {
  it('sem CRON_SECRET configurado, "Bearer undefined" é recusado', async () => {
    delete process.env.CRON_SECRET
    const r = await chamar(cron, { method: 'GET', headers: { authorization: 'Bearer undefined' } })
    expect(r.statusCode).toBe(401)
  })
  it('com o segredo certo, passa', async () => {
    process.env.CRON_SECRET = 'segredo-de-teste-123456'
    const r = await chamar(cron, { method: 'GET', headers: { authorization: 'Bearer segredo-de-teste-123456' } })
    expect(r.statusCode).toBe(200)
  })
  it('segredo errado → 401', async () => {
    process.env.CRON_SECRET = 'segredo-de-teste-123456'
    const r = await chamar(cron, { method: 'GET', headers: { authorization: 'Bearer outro' } })
    expect(r.statusCode).toBe(401)
  })
})

describe('webhook do Bling', () => {
  function requisicao(corpo, assinatura) {
    const req = Readable.from([Buffer.from(corpo)])
    req.method = 'POST'
    req.headers = assinatura ? { 'x-bling-signature-256': assinatura } : {}
    return req
  }
  function responder(handler, req) {
    return new Promise(resolve => {
      const res = {
        statusCode: 200,
        status(c) { this.statusCode = c; return this },
        json() { resolve(this) }, end() { resolve(this) },
      }
      handler(req, res)
    })
  }
  it('sem BLING_CLIENT_SECRET configurado → 503 controlado (antes quebrava)', async () => {
    delete process.env.BLING_CLIENT_SECRET
    const r = await responder(webhook, requisicao('{}', 'sha256=abc'))
    expect(r.statusCode).toBe(503)
  })
  it('assinatura errada → 401', async () => {
    process.env.BLING_CLIENT_SECRET = 'segredo'
    const r = await responder(webhook, requisicao('{"event":"order.deleted","data":{"id":1}}', 'sha256=' + '0'.repeat(64)))
    expect(r.statusCode).toBe(401)
  })
  it('assinatura certa → 200 e marca o pedido excluído', async () => {
    process.env.BLING_CLIENT_SECRET = 'segredo'
    const corpo = '{"event":"order.deleted","data":{"id":42}}'
    const assinatura = 'sha256=' + createHmac('sha256', 'segredo').update(corpo).digest('hex')
    const r = await responder(webhook, requisicao(corpo, assinatura))
    expect(r.statusCode).toBe(200)
    expect(fs.ler('pedidos', '42')).toMatchObject({ excluido: true })
  })
})

describe('notificações', () => {
  const registrar = token => chamar(notificacoes, { token: 'admin', body: { acao: 'registrar', token } })
  it.each([['com barra', 'abc/def/ghi/jkl/mno/pqrst'], ['curto', 'abc'], ['não texto', 12345], ['enorme', 'a'.repeat(5000)]])('token %s → 400', async (_, token) => {
    expect((await registrar(token)).statusCode).toBe(400)
  })
  it('token válido é guardado com id resumido (hash), não o próprio token', async () => {
    const token = 'fcm:APA91bExemploDeTokenValido_123-abc'
    expect((await registrar(token)).statusCode).toBe(200)
    const [[id, doc]] = [...fs.dados.get('notificacoes_tokens').entries()]
    expect(id).not.toBe(token)
    expect(doc.token).toBe(token)
  })
})
