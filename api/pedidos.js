import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { rota, exigirAdmin, HttpError } from './_lib/auth.js'
import { blingFetch } from './_lib/bling.js'
import {
  colPedidos, colOrcamentos, esperar, situacoesVendas, classificar, idSituacao,
  detalharPedido, sincronizarPedidos, ultimaSincronizacaoPedidos, lerNota, avisarNota, MARCA_SITE,
  marcarExcluido, pedidoExisteNoBling,
} from './_lib/pedidos.js'
import { avisarUmaVez, nomeUsuario } from './_lib/notificar.js'
import { reservar, concluir, liberar } from './_lib/trava.js'
import { brl, dataISO, dataValida } from '../shared/formato.js'
import { notaAutorizada, notaFalhou, idBlingValido, ACAO_PEDIDO as ACAO } from '../shared/regras.js'

// Pedidos vão para o Bling (com cópia no Firestore para listas rápidas).
// Orçamentos ficam só no site.

const LIMITE_ITENS     = 200
const LIMITE_DETALHES  = 200
const PAGINAS_PRODUTOS = 20  // 20 × 100 produtos
const PAUSA_BLING_MS   = 350 // limite do Bling: 3 requisições por segundo
const PRECO_MAXIMO     = 1_000_000
const QTD_MAXIMA       = 1_000_000

// Timestamps do Firestore → milissegundos (para o navegador)
function serializar(obj) {
  if (obj instanceof Timestamp) return obj.toMillis()
  if (Array.isArray(obj)) return obj.map(serializar)
  if (obj && typeof obj === 'object') return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, serializar(v)]))
  return obj
}

function exigirId(id, nome = 'pedido') {
  if (!idBlingValido(id)) throw new HttpError(400, `Identificador de ${nome} inválido.`)
  return String(id)
}

// Chave única gerada pelo navegador (crypto.randomUUID) ou derivada do orçamento
const chaveValida = c => typeof c === 'string' && /^[\w-]{8,80}$/.test(c)

async function produtosBling() {
  const todos = []
  for (let pagina = 1; pagina <= PAGINAS_PRODUTOS; pagina++) {
    const { data = [] } = await blingFetch('/produtos', { query: { pagina, limite: 100, criterio: 2, tipo: 'T' } })
    todos.push(...data.map(p => ({ id: String(p.id), nome: p.nome, codigo: p.codigo ?? '', preco: p.preco ?? 0 })))
    if (data.length < 100) break
    await esperar(PAUSA_BLING_MS)
  }
  return todos
}

async function formasPagamento() {
  const { data = [] } = await blingFetch('/formas-pagamentos', { query: { limite: 100 } })
  return data
    .filter(f => f.situacao !== 0)
    .map(f => ({ id: String(f.id), descricao: f.descricao, padrao: f.padrao === 1 }))
}

async function naturezas() {
  const { data = [] } = await blingFetch('/naturezas-operacoes', { query: { limite: 100 } })
  return data.map(n => ({ id: String(n.id), descricao: n.descricao, padrao: n.padrao ?? null }))
}

// Confere cada item e guarda só os campos conhecidos (nada de campos extras vindos do navegador)
function validarItens(itens) {
  if (!Array.isArray(itens) || itens.length === 0) throw new HttpError(400, 'Adicione ao menos um produto.')
  if (itens.length > LIMITE_ITENS) throw new HttpError(400, `No máximo ${LIMITE_ITENS} produtos por pedido.`)
  return itens.map(it => {
    const nome = String(it?.nome ?? '').trim().slice(0, 200)
    if (!nome) throw new HttpError(400, 'Há um produto sem nome no pedido.')
    // Campo vazio ou nulo não vira 0: Number('') e Number(null) dariam 0
    const vazio = v => v === null || v === undefined || (typeof v === 'string' && !v.trim())
    const quantidade = vazio(it.quantidade) ? NaN : Number(it.quantidade)
    const valor      = vazio(it.precoUnitario) ? NaN : Number(it.precoUnitario)
    if (!Number.isFinite(quantidade) || quantidade <= 0 || quantidade > QTD_MAXIMA) {
      throw new HttpError(400, `Quantidade inválida em "${nome}".`)
    }
    if (!Number.isFinite(valor) || valor < 0 || valor > PRECO_MAXIMO) {
      throw new HttpError(400, `Preço inválido em "${nome}".`)
    }
    const blingProdutoId = it.blingProdutoId == null || it.blingProdutoId === '' ? null : String(it.blingProdutoId)
    if (blingProdutoId && !idBlingValido(blingProdutoId)) throw new HttpError(400, `Vínculo com o Bling inválido em "${nome}".`)
    return {
      nome,
      quantidade,
      precoUnitario: Math.round(valor * 100) / 100,
      produtoId:     it.produtoId == null ? null : String(it.produtoId).slice(0, 100),
      blingProdutoId,
      imagem:        typeof it.imagem === 'string' ? it.imagem.slice(0, 500) : null,
      codigo:        String(it.codigo ?? '').slice(0, 60),
      unidade:       String(it.unidade ?? '').slice(0, 10),
    }
  })
}

const totalDe = itens => Math.round(itens.reduce((acc, it) => acc + it.quantidade * it.precoUnitario, 0) * 100) / 100

const resumoCliente = c => ({
  id: c.id ? String(c.id) : null, nome: String(c.nome ?? ''), apelido: String(c.apelido ?? ''),
  numeroDocumento: String(c.numeroDocumento ?? ''), grupoId: c.grupoId ?? null,
})

function lerPrazo(v) {
  if (v === '' || v === null || v === undefined) return 0
  const prazo = Number(v)
  if (!Number.isInteger(prazo) || prazo < 0 || prazo > 365) throw new HttpError(400, 'Prazo de pagamento inválido (use de 0 a 365 dias).')
  return prazo
}

// Monta itens/parcelas/datas no formato do Bling a partir do formulário do site
function corpoBling(p) {
  if (!p?.cliente?.id) throw new HttpError(400, 'Selecione um cliente cadastrado para criar o pedido no Bling.')
  exigirId(p.cliente.id, 'cliente')
  if (!p.formaPagamentoId) throw new HttpError(400, 'Escolha a forma de pagamento.')
  exigirId(p.formaPagamentoId, 'forma de pagamento')
  const itens = validarItens(p.itens)
  const semVinculo = itens.filter(it => !it.blingProdutoId).map(it => it.nome)
  if (semVinculo.length) {
    throw new HttpError(400, `Vincule ao Bling no Catálogo antes de criar o pedido: ${semVinculo.join(', ')}.`)
  }
  const total = totalDe(itens)
  const prazo = lerPrazo(p.prazoDias)
  if (!p.dataEntrega) throw new HttpError(400, 'Informe a data de entrega.')
  if (!dataValida(p.dataEntrega)) throw new HttpError(400, 'Data de entrega inválida.')
  const entrega = p.dataEntrega
  return {
    itens, total, prazo, entrega,
    corpo: {
      contato:      { id: Number(p.cliente.id) },
      dataSaida:    entrega,
      dataPrevista: entrega,
      itens: itens.map(it => ({
        produto:    { id: Number(it.blingProdutoId) },
        quantidade: it.quantidade,
        valor:      it.precoUnitario,
        descricao:  it.nome,
      })),
      parcelas: [{
        dataVencimento: dataISO(prazo),
        valor:          total,
        formaPagamento: { id: Number(p.formaPagamentoId) },
      }],
      observacoes: String(p.obs ?? '').trim().slice(0, 2000),
    },
  }
}

const respostaRepetida = d => ({ id: d.pedidoId, numero: d.numero ?? null, total: d.total ?? null, repetido: true })

async function criarPedido(p, usuario, { forcar = false } = {}) {
  // Valida tudo antes de reservar: erro de digitação não deixa trava para trás
  const { itens, total, prazo, entrega, corpo } = corpoBling(p)

  // Chave única gerada no navegador: se o envio for repetido (clique duplo, fila offline,
  // conexão que caiu no meio), devolve o pedido já criado em vez de criar outro no Bling
  if (!chaveValida(p.chave)) throw new HttpError(400, 'Formulário desatualizado. Recarregue a página e tente de novo.')
  if (p.orcamentoId != null && !chaveValida(String(p.orcamentoId))) throw new HttpError(400, 'Orçamento inválido.')
  const chave = p.chave

  // Pedidos criados antes da trava existir guardavam a chave só no próprio pedido
  const antigo = await colPedidos().where('chave', '==', chave).limit(1).get()
  if (!antigo.empty) {
    const d = antigo.docs[0].data()
    return respostaRepetida({ pedidoId: antigo.docs[0].id, numero: d.numero, total: d.total })
  }

  // Orçamento que já virou pedido não vira outro
  if (p.orcamentoId) {
    const orc = (await colOrcamentos().doc(String(p.orcamentoId)).get()).data()
    if (orc?.convertidoEm) return respostaRepetida({ pedidoId: orc.convertidoEm, numero: orc.convertidoNumero, total: orc.total })
  }

  const trava = await reservar(`pedido-${chave}`, {
    forcar,
    msgAndamento: 'Este pedido já está sendo enviado ao Bling. Aguarde alguns segundos e confira a lista de Pedidos.',
    msgIncerto:   'O envio anterior deste pedido não terminou e não dá para saber se ele chegou ao Bling. Confira na lista de Pedidos (ou no Bling) antes de enviar de novo.',
  })
  if (!trava.reservado) return respostaRepetida(trava.dados)

  let id, numero
  try {
    corpo.data = dataISO()
    corpo.observacoesInternas = MARCA_SITE
    const { data } = await blingFetch('/pedidos/vendas', { method: 'POST', body: corpo })
    // O Bling disse que deu certo mas não devolveu o número do pedido: não dá para saber o que foi criado
    if (!idBlingValido(data?.id)) throw new HttpError(502, 'O Bling não informou o pedido criado. Confira a lista de Pedidos (ou o Bling) antes de tentar de novo.')
    id = String(data.id)
    numero = data.numero ?? null
  } catch (err) {
    await liberar(trava.ref, err)
    throw err
  }
  // Daqui em diante o pedido existe no Bling: a trava registra isso antes de qualquer outra coisa
  await concluir(trava.ref, { pedidoId: id, numero, total })

  if (!numero) {
    try { numero = (await blingFetch(`/pedidos/vendas/${id}`)).data?.numero ?? null }
    catch (err) { console.warn('pedido criado sem número', id, err.message) }
    if (numero) await concluir(trava.ref, { pedidoId: id, numero, total })
  }

  await colPedidos().doc(id).set({
    blingId: id, numero, situacao: 'aberto', situacaoNome: 'Em aberto', chave,
    cliente: resumoCliente(p.cliente),
    itens, total, obs: corpo.observacoes,
    formaPagamentoId: String(p.formaPagamentoId), prazoDias: prazo, dataEntrega: entrega,
    data: corpo.data, dataPrevista: entrega,
    origem: 'site', criadoPor: usuario.email, criadoEm: FieldValue.serverTimestamp(), detalheEm: Date.now(),
    atualizadoEm: FieldValue.serverTimestamp(),
  }, { merge: true })
  if (p.orcamentoId) await colOrcamentos().doc(String(p.orcamentoId)).set({ convertidoEm: id, convertidoNumero: numero }, { merge: true })

  // Avisa os outros admins
  const nomeCli = p.cliente.apelido || p.cliente.nome || 'cliente'
  await avisarUmaVez(`pedido-${id}`, {
    titulo: '🛍️ Novo pedido',
    corpo: `${nomeUsuario(usuario)} criou o pedido nº ${numero ?? ''} – ${nomeCli} (${brl(total)})`,
    excetoEmail: usuario.email,
    tag: `pedido-${id}`,
  })
  return { id, numero, total }
}

// Altera um pedido em aberto: o PUT do Bling substitui o pedido inteiro,
// então parte da ficha atual e troca itens, parcelas, datas e observações
async function editarPedido(id, p, usuario) {
  const { itens, total, prazo, entrega, corpo } = corpoBling(p)
  const { data: atual } = await blingFetch(`/pedidos/vendas/${id}`)
  const situacoes = await situacoesVendas()
  const nome = situacoes.find(s => s.id === String(atual.situacao?.id))?.nome ?? ''
  if (classificar(nome) !== 'aberto') throw new HttpError(409, `Só pedidos em aberto podem ser alterados (este está "${nome}").`)

  const { id: _id, numero: _num, situacao: _sit, notaFiscal: _nf, total: _t, totalProdutos: _tp, ...base } = atual
  await blingFetch(`/pedidos/vendas/${id}`, { method: 'PUT', body: { ...base, ...corpo } })

  await colPedidos().doc(id).set({
    cliente: resumoCliente(p.cliente), itens, total, obs: corpo.observacoes,
    formaPagamentoId: String(p.formaPagamentoId), prazoDias: prazo, dataEntrega: entrega, dataPrevista: entrega,
    alteradoPor: usuario.email, alteradoEm: FieldValue.serverTimestamp(), detalheEm: Date.now(),
    atualizadoEm: FieldValue.serverTimestamp(),
  }, { merge: true })
  return { id, numero: atual.numero, total }
}

async function mudarSituacao(id, destino) {
  if (!['concluido', 'cancelado', 'aberto'].includes(destino)) throw new HttpError(400, 'Situação inválida.')
  const idSit = await idSituacao(destino)
  await blingFetch(`/pedidos/vendas/${id}/situacoes/${idSit}`, { method: 'PATCH' })
  const nome = (await situacoesVendas()).find(s => s.id === idSit)?.nome ?? ''
  await colPedidos().doc(id).set({ situacaoId: idSit, situacaoNome: nome, situacao: destino, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true })
  return { id, situacao: destino, situacaoNome: nome }
}

// Garante itens carregados (para PDFs e detalhes); busca no Bling os que faltam
async function detalhes(ids) {
  if (!Array.isArray(ids)) throw new HttpError(400, 'Lista de pedidos inválida.')
  const lista = [...new Set(ids.map(String))].slice(0, LIMITE_DETALHES)
  lista.forEach(id => exigirId(id))
  const out = []
  for (const id of lista) {
    const snap = await colPedidos().doc(id).get()
    const d = snap.data()
    if (d?.itens?.length && d.detalheEm) { out.push({ id, ...d }); continue }
    out.push(await detalharPedido(id))
    await esperar(PAUSA_BLING_MS)
  }
  return out.map(serializar)
}

/* ── Notas fiscais ── */
async function gerarNota(id, tipo, { forcar = false } = {}) {
  if (!['nfe', 'nfce'].includes(tipo)) throw new HttpError(400, 'Tipo de nota inválido.')
  const ref = colPedidos().doc(id)
  const nota = (await ref.get()).data()?.nota
  if (nota?.id && !notaFalhou(nota)) {
    throw new HttpError(409, `Este pedido já tem ${nota.tipo === 'nfce' ? 'NFC-e' : 'NF-e'}${nota.numero ? ' nº ' + nota.numero : ''} (${nota.situacaoTexto || 'pendente'}).`)
  }

  // Trava: fechar e reabrir a janela, ou duas abas, não geram duas notas para o mesmo pedido
  const trava = await reservar(`nota-${id}-${nota?.id ?? 'primeira'}`, {
    forcar,
    msgAndamento: 'A nota deste pedido já está sendo gerada. Aguarde alguns segundos e abra o pedido de novo.',
    msgIncerto:   'A geração anterior da nota não terminou e não dá para saber se ela foi criada. Abra o pedido no Bling para conferir antes de gerar de novo.',
  })
  if (!trava.reservado) {
    // Já gerada por outra chamada: devolve a nota gravada
    const atual = (await ref.get()).data()?.nota
    if (atual?.id) return { nota: atual, naturezaNome: null }
    // A nota foi criada, mas a cópia no pedido não chegou a ser gravada: grava agora
    if (trava.dados.notaId) {
      const recuperada = await lerNota(tipo, trava.dados.notaId)
      await ref.set({ nota: recuperada, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true })
      return { nota: recuperada, naturezaNome: null }
    }
    throw new HttpError(409, 'A nota deste pedido já foi gerada. Clique em Sincronizar e abra o pedido de novo.')
  }

  let notaId
  try {
    const r = await blingFetch(`/pedidos/vendas/${id}/gerar-${tipo}`, { method: 'POST' })
    notaId = r?.data?.idNotaFiscal ?? r?.idNotaFiscal ?? r?.data?.id
  } catch (err) {
    await liberar(trava.ref, err)
    throw err
  }
  if (!notaId) {
    await liberar(trava.ref, new Error('sem id'))
    throw new HttpError(502, 'O Bling não informou a nota gerada. Abra o pedido no Bling para conferir.')
  }
  await concluir(trava.ref, { notaId: String(notaId) })
  const nova = await lerNota(tipo, notaId)
  await ref.set({ nota: nova, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true })

  let naturezaNome = null
  if (nova.naturezaOperacao) {
    try { naturezaNome = (await naturezas()).find(n => n.id === nova.naturezaOperacao)?.descricao ?? null }
    catch (err) { console.warn('naturezas', err.message) }
  }
  return { nota: nova, naturezaNome }
}

async function enviarNota(id, usuario) {
  const ref = colPedidos().doc(id)
  const doc = (await ref.get()).data()
  const nota = doc?.nota
  if (!nota?.id) throw new HttpError(409, 'Gere a nota antes de enviar.')
  if (notaAutorizada(nota)) return { nota }

  let erroEnvio = null
  try {
    await blingFetch(`/${nota.tipo}/${nota.id}/enviar`, { method: 'POST', query: { enviarEmail: false } })
  } catch (err) { erroEnvio = err }

  const atualizada = await lerNota(nota.tipo, nota.id)
  await ref.set({ nota: atualizada, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true })
  await avisarNota(atualizada, doc, usuario?.email)
  if (erroEnvio && !notaAutorizada(atualizada)) throw erroEnvio
  return { nota: atualizada }
}

async function consultarNota(id, usuario) {
  const ref = colPedidos().doc(id)
  const doc = (await ref.get()).data()
  const nota = doc?.nota
  if (!nota?.id) throw new HttpError(404, 'Este pedido não tem nota.')
  const atualizada = await lerNota(nota.tipo, nota.id)
  await ref.set({ nota: atualizada, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true })
  await avisarNota(atualizada, doc, usuario?.email)
  return { nota: atualizada }
}

/* ── Orçamentos ── */
async function salvarOrcamento(o, usuario) {
  const nomeCliente = String(o?.cliente?.nome || o?.clienteNome || '').trim()
  if (!nomeCliente) throw new HttpError(400, 'Informe o cliente do orçamento.')
  const itens = validarItens(o.itens)
  if (o.id && !chaveValida(String(o.id))) throw new HttpError(400, 'Orçamento inválido.')
  // Orçamento novo usa a chave do navegador como id: reenviar não duplica
  const novoId = chaveValida(o.chave) ? o.chave : null
  const ref = o.id ? colOrcamentos().doc(String(o.id)) : novoId ? colOrcamentos().doc(novoId) : colOrcamentos().doc()
  const jaExiste = !o.id && novoId ? (await ref.get()).exists : false
  const dados = {
    cliente: o.cliente?.id ? resumoCliente(o.cliente)
                           : { id: null, nome: nomeCliente, apelido: '', numeroDocumento: String(o.clienteDocumento ?? ''), grupoId: null },
    itens,
    total: totalDe(itens),
    obs: String(o.obs ?? '').trim().slice(0, 2000),
    formaPagamentoId: o.formaPagamentoId ? String(o.formaPagamentoId) : null,
    prazoDias: lerPrazo(o.prazoDias),
    dataEntrega: dataValida(o.dataEntrega) ? o.dataEntrega : null,
    tabela: ['varejo', 'atacado'].includes(o.tabela) ? o.tabela : null,
    atualizadoEm: FieldValue.serverTimestamp(),
    atualizadoPor: usuario.email,
  }
  if (!o.id && !jaExiste) { dados.criadoEm = FieldValue.serverTimestamp(); dados.criadoPor = usuario.email }
  await ref.set(dados, { merge: true })
  return { id: ref.id, total: dados.total }
}

async function excluirOrcamento(id) {
  if (!chaveValida(String(id ?? ''))) throw new HttpError(400, 'Orçamento inválido.')
  const ref = colOrcamentos().doc(String(id))
  if (!(await ref.get()).exists) throw new HttpError(404, 'Este orçamento já foi excluído.')
  await ref.delete()
  return { ok: true }
}

// Com "desde" devolve só os pedidos alterados depois disso (economiza leituras do Firestore).
// Orçamentos são poucos: sempre vêm todos.
async function listar(desde) {
  const agora = Date.now()
  const consulta = desde ? colPedidos().where('atualizadoEm', '>', Timestamp.fromMillis(desde)) : colPedidos()
  const [pedidos, orcamentos, ultimaEm] = await Promise.all([
    consulta.get(), colOrcamentos().get(), ultimaSincronizacaoPedidos(),
  ])
  return {
    pedidos:    pedidos.docs.map(d => serializar({ id: d.id, ...d.data() })),
    orcamentos: orcamentos.docs.map(d => serializar({ id: d.id, ...d.data() })),
    ultimaSincronizacao: ultimaEm,
    agora,
    incremental: !!desde,
  }
}

export default rota(['GET', 'POST'], async (req, res) => {
  const usuario = await exigirAdmin(req)

  if (req.method === 'GET') {
    const { recurso } = req.query
    if (recurso === 'lista')           return res.json(await listar(Number(req.query.desde) || 0))
    if (recurso === 'produtosBling')   return res.json({ produtos: await produtosBling() })
    if (recurso === 'formasPagamento') return res.json({ formas: await formasPagamento() })
    if (recurso === 'naturezas')       return res.json({ naturezas: await naturezas() })
    throw new HttpError(400, 'Recurso inválido.')
  }

  const corpo = req.body
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) throw new HttpError(400, 'Requisição inválida.')
  try {
    return res.json(await executar(corpo, usuario))
  } catch (err) {
    // "Não encontrado" numa ação sobre um pedido: confere se o pedido foi mesmo excluído no Bling
    const id = idBlingValido(corpo.id) ? String(corpo.id) : null
    if (id && err?.status === 404 && String(err.caminho ?? '').startsWith(`/pedidos/vendas/${id}`)) {
      if (!(await pedidoExisteNoBling(id))) {
        await marcarExcluido(id)
        const e = new HttpError(410, 'Este pedido não existe mais no Bling (foi excluído lá). Ele foi removido da lista.')
        e.excluido = true
        throw e
      }
      if (String(err.caminho).includes('/situacoes/')) {
        throw new HttpError(409, 'O Bling não reconheceu a situação escolhida. Adicione o escopo "Situações" no aplicativo Site Cangaço (Bling → Área do Integrador) e reconecte.')
      }
    }
    throw err
  }
})

function executar(corpo, usuario) {
  const forcar = corpo.forcar === true
  switch (corpo.acao) {
    case ACAO.criar:            return criarPedido(corpo.pedido, usuario, { forcar })
    case ACAO.editar:           return editarPedido(exigirId(corpo.id), corpo.pedido, usuario)
    case ACAO.situacao:         return mudarSituacao(exigirId(corpo.id), corpo.para)
    case ACAO.sincronizar:      return sincronizarPedidos({ completo: corpo.completo === true })
    case ACAO.detalhes:         return detalhes(corpo.ids).then(pedidos => ({ pedidos }))
    case ACAO.notaGerar:        return gerarNota(exigirId(corpo.id), corpo.tipo, { forcar })
    case ACAO.notaEnviar:       return enviarNota(exigirId(corpo.id), usuario)
    case ACAO.notaConsultar:    return consultarNota(exigirId(corpo.id), usuario)
    case ACAO.orcamentoSalvar:  return salvarOrcamento(corpo.orcamento, usuario)
    case ACAO.orcamentoExcluir: return excluirOrcamento(corpo.id)
    default: throw new HttpError(400, 'Ação inválida.')
  }
}
