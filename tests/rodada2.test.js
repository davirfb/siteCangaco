// Casos que a banca de revisão (2ª rodada) encontrou quebrando: ficam aqui para não voltarem.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { lerNumero, dataValida, dataISO } from '../shared/formato.js'
import { ADMINS } from '../shared/admins.js'
import { limparItem } from '../src/components/context/CartContext.jsx'
import { somarProducao, prazoEmDias } from '../src/lib/pedidos.js'
import { problemaNosItens } from '../src/lib/criarPedido.js'
import { etapaDaNota, ETAPA } from '../src/pages/admin/NotaFiscal.jsx'

describe('lerNumero (jeito brasileiro)', () => {
  it.each([
    ['1.500', 1500], ['12.000.000', 12000000], ['1.234,56', 1234.56], ['10,50', 10.5],
    ['10,', 10], ['10.5', 10.5], ['R$ 5', 5], ['R$ 1.234,56', 1234.56], [' 7 ', 7],
  ])('"%s" → %s', (entrada, esperado) => expect(lerNumero(entrada)).toBe(esperado))

  it.each(['1e3', '0x10', '1,234.56', 'abc', '', '10,5,0', '--1'])('"%s" → inválido', entrada => {
    expect(lerNumero(entrada)).toBeNaN()
  })
})

describe('datas', () => {
  it('dataValida recusa anos fora de 2000–2099', () => {
    expect(dataValida('0000-01-01')).toBe(false)
    expect(dataValida('1999-12-31')).toBe(false)
    expect(dataValida('2024-02-29')).toBe(true)
  })
  it('dataISO a partir de outro momento usa o fuso de Brasília', () => {
    // 02:30 UTC de 1º/jan = 23:30 de 31/dez em Brasília
    expect(dataISO(0, Date.UTC(2027, 0, 1, 2, 30))).toBe('2026-12-31')
  })
})

describe('carrinho', () => {
  it('preço com vírgula vira número (não some do carrinho)', () => {
    expect(limparItem({ id: 1, preco: '10,50', quantidade: 2 })).toMatchObject({ preco: 10.5, quantidade: 2 })
  })
})

describe('resumo de produção', () => {
  const catalogo = [{ id: 'c1', nome: 'Castanha 250g', blingProdutoId: '5', qtdFardo: 12 }]

  it('junta o mesmo produto com e sem vínculo, e casa id numérico com texto', () => {
    const r = somarProducao([
      { itens: [{ nome: 'castanha', quantidade: 2, precoUnitario: 10, blingProdutoId: 5 }] },
      { itens: [{ nome: 'Castanha', quantidade: '3', precoUnitario: '10', produtoId: 'c1' }] },
    ], catalogo)
    expect(r).toEqual([{ nome: 'Castanha 250g', quantidade: 5, valor: 50, qtdFardo: 12 }])
  })
  it('quantidade com vírgula soma certo', () => {
    expect(somarProducao([{ itens: [{ nome: 'X', quantidade: '2,5', precoUnitario: 2 }] }])[0].quantidade).toBe(2.5)
  })
  it('nomes como "constructor" e "__proto__" não quebram nem somem', () => {
    const r = somarProducao([{ itens: [{ nome: 'constructor', quantidade: 1 }, { nome: '__proto__', quantidade: 2 }] }])
    expect(r.map(x => x.quantidade).sort()).toEqual([1, 2])
    expect({}.quantidade).toBeUndefined()
  })
})

describe('prazo em dias', () => {
  it('devolve sempre número inteiro ≥ 0', () => {
    expect(prazoEmDias({ prazoDias: '30' })).toBe(30)
    expect(prazoEmDias({ data: 'lixo', parcelas: [{ dataVencimento: '2026-01-10' }] })).toBe(0)
    expect(prazoEmDias({ data: '2026-01-01', parcelas: [{ dataVencimento: '2026-01-15' }] })).toBe(14)
  })
})

describe('itens do pedido', () => {
  it('lista vazia ou ausente tem mensagem clara', () => {
    expect(problemaNosItens([])).toMatch(/ao menos um produto/)
    expect(problemaNosItens(null)).toMatch(/ao menos um produto/)
  })
})

describe('nota fiscal', () => {
  it('nota bloqueada no Bling não libera o envio', () => {
    expect(etapaDaNota({ situacao: 11 })).toBe(ETAPA.rejeitada)
    expect(etapaDaNota({ situacao: 1 })).toBe(ETAPA.revisar)
    expect(etapaDaNota({ situacao: 5 })).toBe(ETAPA.pronta)
  })
})

describe('lista de admins', () => {
  it('é a mesma em shared/admins.js e em firestore.rules', () => {
    const regras = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
    const daRegra = [...regras.matchAll(/'([^']+@[^']+)'/g)].map(m => m[1]).sort()
    expect(daRegra).toEqual([...ADMINS].sort())
  })
})
