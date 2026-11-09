import { describe, it, expect, vi } from 'vitest'
import { brl, dataValida, lerNumero, semAcento, soDigitos } from '../shared/formato.js'
import { cpfValido, cnpjValido } from '../shared/documento.js'
import { notaAutorizada, notaFalhou, visivelNoSite, idBlingValido } from '../shared/regras.js'
import { ehEmailAdmin } from '../shared/admins.js'
import { nomeExibicao, filtrarClientes, buscarCep, formatarDocumento } from '../src/lib/clientes.js'
import { limparItem } from '../src/components/context/CartContext.jsx'
import { classificar } from '../api/_lib/pedidos.js'
import { problemaNosItens } from '../src/lib/criarPedido.js'

describe('formatação', () => {
  it('brl', () => {
    expect(brl(10.5)).toBe('R$ 10,50')
    expect(brl('abc')).toBe('R$ 0,00')
    expect(brl(null)).toBe('R$ 0,00')
  })
  it('dataValida recusa datas impossíveis', () => {
    expect(dataValida('2026-12-31')).toBe(true)
    expect(dataValida('2028-02-29')).toBe(true)
    expect(dataValida('2026-02-29')).toBe(false)
    expect(dataValida('2026-13-45')).toBe(false)
    expect(dataValida('31/12/2026')).toBe(false)
    expect(dataValida('')).toBe(false)
  })
  it('lerNumero aceita vírgula e recusa vazio', () => {
    expect(lerNumero('10,50')).toBe(10.5)
    expect(lerNumero('1.234,56')).toBe(1234.56)
    expect(lerNumero('10.5')).toBe(10.5)
    expect(lerNumero('')).toBeNaN()
    expect(lerNumero('abc')).toBeNaN()
  })
  it('semAcento e soDigitos', () => {
    expect(semAcento('São JOÃO')).toBe('sao joao')
    expect(soDigitos(12345678909)).toBe('12345678909')
    expect(soDigitos(null)).toBe('')
  })
})

describe('CPF/CNPJ', () => {
  it('confere dígitos', () => {
    expect(cpfValido('529.982.247-25')).toBe(true)
    expect(cpfValido('529.982.247-26')).toBe(false)
    expect(cpfValido('111.111.111-11')).toBe(false)
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cnpjValido('11.222.333/0001-82')).toBe(false)
  })
  it('formatarDocumento', () => {
    expect(formatarDocumento('52998224725')).toBe('529.982.247-25')
    expect(formatarDocumento('11222333000181')).toBe('11.222.333/0001-81')
  })
})

describe('regras', () => {
  it('situação de nota aceita código ou objeto', () => {
    expect(notaAutorizada(5)).toBe(true)
    expect(notaAutorizada({ situacao: '6' })).toBe(true)
    expect(notaFalhou({ situacao: 4 })).toBe(true)
    expect(notaAutorizada(null)).toBe(false)
  })
  it('visivelNoSite trata texto "false"', () => {
    expect(visivelNoSite({})).toBe(true)
    expect(visivelNoSite({ ativo: 'false' })).toBe(false)
    expect(visivelNoSite({ exibirNoSite: false })).toBe(false)
    expect(visivelNoSite(null)).toBe(false)
  })
  it('idBlingValido', () => {
    expect(idBlingValido('123')).toBe(true)
    expect(idBlingValido(123)).toBe(true)
    expect(idBlingValido('1/../2')).toBe(false)
    expect(idBlingValido(undefined)).toBe(false)
  })
  it('lista de admins ignora maiúsculas', () => {
    expect(ehEmailAdmin('EmpresaCangaco@gmail.com')).toBe(true)
    expect(ehEmailAdmin('outro@gmail.com')).toBe(false)
    expect(ehEmailAdmin(undefined)).toBe(false)
  })
  it('classificar situação do Bling', () => {
    expect(classificar('Atendido')).toBe('concluido')
    expect(classificar('Não atendido')).toBe('outro')
    expect(classificar('Em aberto')).toBe('aberto')
    expect(classificar('Cancelado')).toBe('cancelado')
  })
})

describe('clientes (navegador)', () => {
  it('nomeExibicao(null) não quebra', () => {
    expect(nomeExibicao(null)).toBe('')
    expect(nomeExibicao({ apelido: '  ', nome: 'Maria' })).toBe('Maria')
  })
  it('buscar "undefined" não traz clientes com campos vazios', () => {
    expect(filtrarClientes([{ nome: 'Maria' }], 'undefined')).toEqual([])
  })
  it('buscarCep sem internet lança erro (a tela avisa) e CEP inexistente devolve null', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(buscarCep('70000-000')).rejects.toThrow()
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ erro: true }) })
    await expect(buscarCep('70000000')).resolves.toBeNull()
    globalThis.fetch = original
  })
})

describe('carrinho', () => {
  it('descarta itens corrompidos', () => {
    expect(limparItem(null)).toBeNull()
    expect(limparItem({ id: 1, preco: 'abc', quantidade: 1 })).toBeNull()
    expect(limparItem({ id: 1, preco: 5, quantidade: -2 })).toBeNull()
  })
  it('converte texto e respeita o mínimo de atacado', () => {
    expect(limparItem({ id: 1, preco: '5', quantidade: '2' })).toMatchObject({ preco: 5, quantidade: 2 })
    expect(limparItem({ id: 1, preco: 5, quantidade: 3, qtdMinima: 10 })).toMatchObject({ quantidade: 10 })
  })
})

describe('itens do Criar Pedido', () => {
  it('acusa quantidade e preço inválidos antes de enviar ou guardar na fila', () => {
    expect(problemaNosItens([{ nome: 'A', quantidade: 1, precoUnitario: '10,50' }])).toBe('')
    expect(problemaNosItens([{ nome: 'A', quantidade: '', precoUnitario: 1 }])).toMatch(/Quantidade/)
    expect(problemaNosItens([{ nome: 'A', quantidade: -5, precoUnitario: 1 }])).toMatch(/Quantidade/)
    expect(problemaNosItens([{ nome: 'A', quantidade: 1, precoUnitario: '' }])).toMatch(/Preço/)
  })
})
