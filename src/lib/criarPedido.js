import { gravarRascunho, limparRascunhos, avisarRascunhoTrocado } from '../hooks/useRascunho.js'
import { dataISO, lerNumero } from '../../shared/formato.js'

// Regras do Criar Pedido que não dependem de tela.

export const PREFIXO_CRIAR_PEDIDO = 'rascunho:criarPedido:'
const PREFIXO = PREFIXO_CRIAR_PEDIDO
const hojeISO = () => dataISO()

// Dados do cliente que viajam com o pedido
export const clienteParaPedido = c => c && ({
  id: c.id, nome: c.nome, apelido: c.apelido ?? '', numeroDocumento: c.numeroDocumento ?? '',
  grupoId: c.grupoId ?? null, celular: c.celular || c.telefone || '', destaques: c.destaques ?? [],
  tabelaPreco: c.tabelaPreco ?? null,
})

// Confere os itens antes de enviar ou guardar na fila. Devolve a mensagem de erro ou ''.
export function problemaNosItens(itens) {
  if (!Array.isArray(itens) || itens.length === 0) return 'Adicione ao menos um produto.'
  for (const it of itens) {
    const qtd = lerNumero(it.quantidade)
    const preco = lerNumero(it.precoUnitario)
    if (!Number.isFinite(qtd) || qtd <= 0) return `Quantidade inválida em "${it.nome}": use um número maior que zero.`
    if (!Number.isFinite(preco) || preco < 0) return `Preço inválido em "${it.nome}": deixe 0 ou mais (use vírgula ou ponto para centavos).`
  }
  return ''
}

// Preço do produto conforme a tabela (atacado usa o preço de atacado, se houver)
export const precoDe = (p, tabela) => tabela === 'atacado' && p.precoAtacado != null ? Number(p.precoAtacado) : Number(p.preco ?? 0)

// Há um pedido sendo montado no Criar Pedido (cliente ou produtos) que ainda não foi enviado?
export function temPedidoEmMontagem() {
  // Cada campo lido à parte: um rascunho ilegível não esconde os outros
  const ler = k => {
    try { return JSON.parse(localStorage.getItem(PREFIXO + k)) }
    catch { return null }
  }
  if (ler('resultado')) return false // já foi enviado: a tela mostra o resultado
  const temTexto = v => typeof v === 'string' && v.trim() !== ''
  return (Array.isArray(ler('itens')) && ler('itens').length > 0)
    || !!ler('cliente') || temTexto(ler('texto')) || temTexto(ler('obs'))
}

// Abre um pedido em aberto (edição) ou um orçamento no formulário do Criar Pedido.
// Escreve no rascunho e avisa: se o formulário já estiver aberto, ele recarrega com estes dados.
// Se já houver um pedido sendo montado, pergunta antes de substituir. Devolve false se o usuário desistir.
export function abrirNoCriarPedido({ cliente, clienteNome, itens, obs, formaPagamentoId, prazoDias, dataEntrega, tabela, editandoId, editandoNumero, orcamentoId, chave }) {
  if (temPedidoEmMontagem() && !window.confirm('Há um pedido sendo montado no Criar Pedido que ainda não foi enviado.\n\nSubstituir por este? O que estava sendo montado será perdido.')) return false
  const grava = (k, v) => gravarRascunho(PREFIXO + k, v)
  limparRascunhos(PREFIXO)
  grava('cliente', cliente ?? null)
  grava('texto', cliente ? '' : (clienteNome ?? ''))
  grava('itens', itens ?? [])
  grava('obs', obs ?? '')
  if (formaPagamentoId) grava('formaId', formaPagamentoId)
  grava('prazo', prazoDias ?? 0)
  grava('entrega', dataEntrega || hojeISO())
  if (tabela) grava('tabela', tabela)
  grava('edicao', editandoId ? { id: editandoId, numero: editandoNumero ?? null } : null)
  grava('orcamentoId', orcamentoId ?? null)
  if (chave) grava('chave', chave)
  avisarRascunhoTrocado(PREFIXO)
  return true
}

