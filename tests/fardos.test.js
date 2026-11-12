import { describe, it, expect } from 'vitest'
import { textoFardos } from '../src/utils/gerarPDF.js'
import { comFardos } from '../src/lib/pedidos.js'

describe('quantidade em fardos nos PDFs', () => {
  it.each([
    [24, 12, '2 fardos'],
    [12, 12, '1 fardo'],
    [27, 12, '2 fardos + 3 un'],
    [5, 12, null],   // não chega a um fardo
    [24, 0, null],   // produto sem fardo
    [24, 1, null],
  ])('%s un em fardos de %s → %s', (qtd, fardo, esperado) => {
    expect(textoFardos(qtd, fardo)).toBe(esperado)
  })

  it('pega o fardo do Catálogo pelo vínculo com o Bling ou pelo id, e respeita o fardo do próprio item', () => {
    const catalogo = [{ id: 'c1', blingProdutoId: '5', qtdFardo: 12 }, { id: 'c2', qtdFardo: 6 }]
    const itens = comFardos([
      { nome: 'A', quantidade: 24, blingProdutoId: 5 },
      { nome: 'B', quantidade: 12, produtoId: 'c2' },
      { nome: 'C', quantidade: 10, produtoId: 'c2', qtdFardo: 5 },
      { nome: 'D', quantidade: 3 },
    ], catalogo)
    expect(itens.map(i => i.qtdFardo)).toEqual([12, 6, 5, 0])
  })
})
