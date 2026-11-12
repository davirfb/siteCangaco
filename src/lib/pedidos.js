// Regras da página Pedidos que não dependem de tela (dá para testar sem React).
import { DIA_MS, lerNumero, semAcento } from '../../shared/formato.js'

const numeroOuZero = v => { const n = lerNumero(v); return Number.isFinite(n) ? n : 0 }

// Produto do Catálogo de um item de pedido: pelo vínculo com o Bling ou pelo id do Catálogo
export function produtoDoItem(it, catalogo = []) {
  const bling = it.blingProdutoId != null && it.blingProdutoId !== '' ? String(it.blingProdutoId) : null
  return (catalogo ?? []).find(x => (bling && String(x.blingProdutoId ?? '') === bling) || (it.produtoId && x.id === it.produtoId))
}

// Itens com o tamanho do fardo do Catálogo (para os PDFs). Um fardo que o item já trouxer vale mais.
export const comFardos = (itens, catalogo) =>
  (itens ?? []).map(it => ({ ...it, qtdFardo: Number(it.qtdFardo) || produtoDoItem(it, catalogo)?.qtdFardo || 0 }))

// Soma a quantidade de cada produto em vários pedidos (resumo de produção).
// Junta pelo produto do Catálogo quando dá para identificar (vínculo com o Bling ou id do Catálogo);
// sem isso, pelo nome. Usa o nome e o fardo do Catálogo, se houver.
export function somarProducao(pedidos, catalogo = []) {
  const soma = new Map() // Map: nomes como "constructor" ou "__proto__" não atrapalham
  for (const p of pedidos ?? []) {
    for (const it of p.itens ?? []) {
      const doCatalogo = produtoDoItem(it, catalogo)
      // Fora do Catálogo, junta pelo nome: o resumo é lido pelo nome do produto
      const chave = doCatalogo ? `catalogo:${doCatalogo.id}` : `nome:${semAcento(it.nome).trim()}`
      const atual = soma.get(chave) ?? { nome: doCatalogo?.nome || it.nome, quantidade: 0, valor: 0, qtdFardo: doCatalogo?.qtdFardo ?? 0 }
      const qtd = numeroOuZero(it.quantidade)
      atual.quantidade += qtd
      atual.valor += qtd * numeroOuZero(it.precoUnitario)
      soma.set(chave, atual)
    }
  }
  return [...soma.values()].sort((a, b) => String(a.nome).localeCompare(String(b.nome)))
}

// Prazo de pagamento em dias (número inteiro ≥ 0): o gravado no pedido,
// ou a distância entre a data do pedido e o 1º vencimento
export function prazoEmDias(p) {
  const gravado = lerNumero(p?.prazoDias)
  if (Number.isInteger(gravado) && gravado >= 0) return gravado
  const vencimento = p?.parcelas?.[0]?.dataVencimento
  if (!vencimento || !p?.data) return 0
  const dias = Math.round((new Date(vencimento) - new Date(p.data)) / DIA_MS)
  return Number.isFinite(dias) ? Math.max(0, dias) : 0
}

// Ordem das listas: data do pedido, depois número
export const ordemPedidos = (a, b) =>
  String(a.data ?? '').localeCompare(String(b.data ?? '')) || (a.numero ?? 0) - (b.numero ?? 0)
