import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { criarFirestoreFalso, criarAuthFalso, chamar } from './apoio/firestoreFalso.js'
import { ordenarRota, linkRota, distanciaM } from '../shared/prospeccao.js'

const fs = criarFirestoreFalso()
const usuarios = { admin: { email: 'empresacangaco@gmail.com', email_verified: true }, outro: { email: 'x@y.com', email_verified: true } }
vi.mock('../api/_lib/firebaseAdmin.js', () => ({ adminDb: fs.adminDb, adminAuth: criarAuthFalso(usuarios) }))

const { default: prospeccao } = await import('../api/prospeccao.js')

const lugar = (id, nome, tags = {}) => ({
  type: 'node', id, lat: -8.05, lon: -34.9,
  tags: { name: nome, 'addr:street': 'Rua A', 'addr:housenumber': '1', phone: '+55 81 99999-0000', ...tags },
})
let consultas
beforeEach(() => {
  fs.limpar()
  consultas = []
  vi.stubGlobal('fetch', async (url, opcoes) => {
    consultas.push(opcoes.body.get('data'))
    return {
      ok: true, status: 200,
      json: async () => ({ elements: [
        lugar(1, 'Mercado Bom', { shop: 'supermarket' }),
        lugar(2, 'Bar do Zé', { amenity: 'bar', website: 'javascript:alert(1)' }),
        { type: 'way', id: 3, center: { lat: -8.06, lon: -34.91 }, tags: { name: 'Açougue Boi', shop: 'butcher' } },
      ] }),
    }
  })
})
afterEach(() => { vi.unstubAllGlobals() })

const post = (body, token = 'admin') => chamar(prospeccao, { token, body })
const busca = { acao: 'buscar', lat: -8.05, lng: -34.9, raio: 2000, categorias: ['mercados', 'bares'] }

describe('prospecção', () => {
  it('só admin', async () => {
    expect((await post(busca, 'outro')).statusCode).toBe(403)
  })
  it('busca grava os prospects como "novo" e registra a consulta', async () => {
    const r = await post(busca)
    expect(r.statusCode).toBe(200)
    // O açougue veio do mapa, mas a categoria não foi marcada: fica de fora
    expect(r.corpo.busca).toMatchObject({ total: 2, novos: 2, por: 'empresacangaco@gmail.com', raio: 2000 })
    expect(fs.ler('prospects', 'o_n1')).toMatchObject({ nome: 'Mercado Bom', status: 'novo', categoria: 'mercados', tipoNome: 'Supermercado', endereco: 'Rua A, 1' })
    expect(fs.ler('prospects', 'o_n2')).toMatchObject({ categoria: 'bares', site: '' }) // link perigoso descartado
    expect(consultas[0]).toContain('around:2000,-8.05,-34.9')
    expect(consultas[0]).toContain('"shop"~"^(supermarket|grocery|wholesale)$"')
    const lista = await chamar(prospeccao, { token: 'admin', method: 'GET' })
    expect(lista.corpo.buscas).toHaveLength(1)
    expect(lista.corpo.prospects).toHaveLength(2)
  })
  it('buscar de novo não apaga a situação nem o histórico', async () => {
    await post(busca)
    await post({ acao: 'registrar', id: 'o_n1', status: 'aceitou', detalhes: '10 fardos' })
    const r = await post(busca)
    expect(r.corpo.busca.novos).toBe(0)
    expect(fs.ler('prospects', 'o_n1')).toMatchObject({ status: 'aceitou', historico: [{ status: 'aceitou', detalhes: '10 fardos' }] })
  })
  it('raio fora do limite ou sem categoria → 400 e nada vai ao mapa', async () => {
    expect((await post({ ...busca, raio: 999999 })).statusCode).toBe(400)
    expect((await post({ ...busca, categorias: ['inventada'] })).statusCode).toBe(400)
    expect(consultas).toHaveLength(0)
  })
  it('servidor do OpenStreetMap lotado → tenta o próximo; todos lotados → 503 com aviso', async () => {
    const urls = []
    const original = globalThis.fetch
    vi.stubGlobal('fetch', async (url, o) => { urls.push(url); return urls.length === 1 ? { ok: false, status: 429, json: async () => null } : original(url, o) })
    expect((await post(busca)).statusCode).toBe(200)
    expect(new Set(urls).size).toBe(2)

    vi.stubGlobal('fetch', async () => { throw new DOMException('tempo', 'TimeoutError') })
    const r = await post(busca)
    expect(r.statusCode).toBe(503)
    expect(r.corpo.erro).toMatch(/ocupado/)
  })
  it('cadastro manual exige nome e local; site precisa de http', async () => {
    expect((await post({ acao: 'salvar', prospect: { nome: '', lat: -8, lng: -34 } })).statusCode).toBe(400)
    expect((await post({ acao: 'salvar', prospect: { nome: 'Bodega', lat: null, lng: -34 } })).statusCode).toBe(400)
    expect((await post({ acao: 'salvar', prospect: { nome: 'Bodega', lat: -8, lng: -34, site: 'javascript:alert(1)' } })).statusCode).toBe(400)
    const ok = await post({ acao: 'salvar', prospect: { nome: 'Bodega', lat: -8, lng: -34, pessoas: 'Seu João' } })
    expect(ok.corpo).toMatchObject({ origem: 'manual', status: 'novo', pessoas: 'Seu João' })
  })
  it('editar prospect do mapa muda só as anotações', async () => {
    await post(busca)
    await post({ acao: 'salvar', prospect: { id: 'o_n1', nome: 'Outro Nome', sobre: 'Aceita produto novo' } })
    expect(fs.ler('prospects', 'o_n1')).toMatchObject({ nome: 'Mercado Bom', sobre: 'Aceita produto novo' })
  })
  it('registrar com situação inválida → 400', async () => {
    await post(busca)
    expect((await post({ acao: 'registrar', id: 'o_n1', status: 'talvez' })).statusCode).toBe(400)
  })
})

describe('rota', () => {
  it('visita sempre o mais próximo primeiro e monta o link do Google Maps', () => {
    const origem = { lat: 0, lng: 0 }
    const longe = { lat: 0, lng: 0.03 }, perto = { lat: 0, lng: 0.01 }, meio = { lat: 0, lng: 0.02 }
    expect(ordenarRota(origem, [longe, perto, meio])).toEqual([perto, meio, longe])
    const url = new URL(linkRota([perto, longe]))
    expect(url.searchParams.get('destination')).toBe('0,0.03')
    expect(url.searchParams.get('waypoints')).toBe('0,0.01')
    expect(Math.round(distanciaM(origem, perto))).toBe(1112)
  })
})
