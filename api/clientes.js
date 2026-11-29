import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { rota, exigirAdmin, HttpError } from './_lib/auth.js'
import { blingFetch } from './_lib/bling.js'
import { colClientes, colGrupos, paraCache, sincronizarClientes, ultimaSincronizacao } from './_lib/clientes.js'
import { adminDb } from './_lib/firebaseAdmin.js'
import { reservar, concluir, liberar } from './_lib/trava.js'
import { soDigitos } from '../shared/formato.js'
import { idBlingValido } from '../shared/regras.js'
import { documentoValido } from '../shared/documento.js'

// Campos aceitos pelo Bling ao criar/alterar um contato (POST/PUT /contatos)
const CAMPOS_BLING = [
  'nome', 'codigo', 'situacao', 'numeroDocumento', 'telefone', 'celular', 'fantasia', 'tipo',
  'indicadorIe', 'ie', 'rg', 'inscricaoMunicipal', 'orgaoEmissor', 'email', 'emailNotaFiscal',
  'orgaoPublico', 'endereco', 'vendedor', 'dadosAdicionais', 'financeiro', 'pais', 'tiposContato', 'pessoasContato',
]
// Campos que o formulário do site edita
const CAMPOS_FORM = [
  'nome', 'fantasia', 'tipo', 'numeroDocumento', 'indicadorIe', 'ie',
  'email', 'emailNotaFiscal', 'telefone', 'celular',
]

const limparDestaques = lista => [...new Set((Array.isArray(lista) ? lista : []).map(d => String(d).trim().slice(0, 100)).filter(Boolean))].slice(0, 20)

const exigirIdCliente = id => {
  if (!idBlingValido(id)) throw new HttpError(400, 'Identificador de cliente inválido.')
  return String(id)
}
// Ids de grupo são gerados pelo Firestore (letras e números)
const exigirIdGrupo = id => {
  if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id)) throw new HttpError(400, 'Grupo inválido.')
  return id
}

// Campos que existem só no site
function camposSite(c) {
  return { apelido: c?.apelido ?? '', destaques: c?.destaques ?? [], grupoId: c?.grupoId ?? null, tabelaPreco: c?.tabelaPreco ?? null }
}

const pick = (obj, campos) => Object.fromEntries(campos.filter(k => obj?.[k] !== undefined).map(k => [k, obj[k]]))

// Ficha completa vem do Bling (fonte mais nova: salvar sobrescreve o Bling com o formulário).
// Com o Bling fora do ar ou desconectado, devolve a última ficha guardada no Firestore.
async function detalhe(id) {
  const ref = colClientes().doc(String(id))
  const snapP = ref.get()
  let data
  try {
    ({ data } = await blingFetch(`/contatos/${id}`))
  } catch (err) {
    if (err.status && err.status < 500 && err.status !== 409) throw err
    const salvo = (await snapP).data()
    if (!salvo?.ficha) throw err
    return { ...salvo.ficha, id: String(id), ...camposSite(salvo), offline: true }
  }
  const snap = await snapP
  const ficha = { ...pick(data, CAMPOS_FORM), endereco: { geral: data.endereco?.geral ?? {} } }
  await ref.set({ ...paraCache(data), ficha }, { merge: true })
  return { ...data, ...camposSite(snap.data()) }
}

async function salvar(cliente, { forcar = false } = {}) {
  if (!cliente || typeof cliente !== 'object') throw new HttpError(400, 'Dados do cliente inválidos.')
  if (typeof cliente.nome !== 'string' || !cliente.nome.trim()) throw new HttpError(400, 'Informe o nome do cliente.')

  // Só texto nos campos do formulário (número, objeto ou lista viram erro claro, não "trim is not a function")
  const campos = pick(cliente, CAMPOS_FORM)
  for (const [k, v] of Object.entries(campos)) {
    if (v !== null && typeof v !== 'string' && typeof v !== 'number') throw new HttpError(400, `Campo "${k}" inválido.`)
    campos[k] = typeof v === 'string' ? v.trim().slice(0, 200) : v
  }
  if (campos.numeroDocumento !== undefined && campos.numeroDocumento !== null) {
    const digitado = String(campos.numeroDocumento)
    // Só números e a máscara (. - /): "abc" não pode virar "documento vazio" sem aviso
    if (!/^[\d.\-/\s]*$/.test(digitado)) throw new HttpError(400, 'CPF/CNPJ inválido: use só números.')
    campos.numeroDocumento = soDigitos(digitado)
    if (campos.numeroDocumento && !documentoValido(campos.numeroDocumento)) {
      throw new HttpError(400, 'CPF/CNPJ inválido: confira os números.')
    }
  }
  // Tipo de pessoa pelo documento (11 dígitos = CPF = física). Sem documento, usa o informado;
  // sem nenhum dos dois, na edição mantém o do Bling (decidido mais abaixo) e no cadastro usa jurídica.
  const tipoPeloDocumento = { 11: 'F', 14: 'J' }[campos.numeroDocumento?.length]
  const tipoInformado = ['F', 'J', 'E'].includes(campos.tipo) ? campos.tipo : null
  delete campos.tipo
  const tipoDefinido = tipoPeloDocumento ?? tipoInformado
  if (campos.indicadorIe === '' || campos.indicadorIe === null) delete campos.indicadorIe
  if (campos.indicadorIe !== undefined) {
    campos.indicadorIe = Number(campos.indicadorIe)
    if (![1, 2, 9].includes(campos.indicadorIe)) throw new HttpError(400, 'Indicador de IE inválido.')
  }
  const geral = Object.fromEntries(Object.entries(cliente.endereco?.geral ?? {})
    .filter(([, v]) => typeof v === 'string')
    .map(([k, v]) => [k, v.trim().slice(0, 200)]))

  let id = cliente.id ? exigirIdCliente(cliente.id) : null
  if (id) {
    // PUT substitui o contato inteiro: parte da ficha atual e aplica só o que o formulário mudou
    const { data: atual } = await blingFetch(`/contatos/${id}`)
    const corpo = {
      ...pick(atual, CAMPOS_BLING),
      ...campos,
      tipo: tipoDefinido ?? atual.tipo ?? 'J',
      endereco: { ...atual.endereco, geral: { ...atual.endereco?.geral, ...geral } },
    }
    await blingFetch(`/contatos/${id}`, { method: 'PUT', body: corpo })
  } else {
    // Cadastro novo: a chave do formulário evita criar o mesmo contato duas vezes
    // (clique duplo, conexão que caiu no meio e o usuário clicou de novo)
    if (typeof cliente.chave !== 'string' || !/^[\w-]{8,80}$/.test(cliente.chave)) {
      throw new HttpError(400, 'Formulário desatualizado. Recarregue a página e tente de novo.')
    }
    // Reenvio de um cadastro que já deu certo (a conexão caiu na resposta): devolve o mesmo cliente
    const anterior = (await adminDb.collection('operacoes').doc(`cliente-${cliente.chave}`).get()).data()
    if (anterior?.concluida && idBlingValido(anterior.clienteId)) return detalhe(String(anterior.clienteId))
    // Mesmo CPF/CNPJ já cadastrado: avisa (pode ser filial de propósito, então o usuário decide)
    if (campos.numeroDocumento && cliente.permitirDocumentoRepetido !== true) {
      const existente = await colClientes().where('numeroDocumento', '==', campos.numeroDocumento).limit(1).get()
      if (!existente.empty) {
        const outro = existente.docs[0].data()
        const e = new HttpError(409, `Já existe um cliente com este CPF/CNPJ: "${outro.apelido || outro.nome || 'sem nome'}".`)
        e.extras = { documentoRepetido: true, clienteExistenteId: existente.docs[0].id }
        throw e
      }
    }
    const trava = await reservar(`cliente-${cliente.chave}`, {
      forcar,
      msgAndamento: 'Este cliente já está sendo cadastrado. Aguarde alguns segundos.',
      msgIncerto:   'O cadastro anterior deste cliente não terminou e não dá para saber se ele chegou ao Bling. Procure o cliente na lista (clique em Sincronizar) antes de cadastrar de novo.',
    })
    if (!trava.reservado) return detalhe(exigirIdCliente(trava.dados.clienteId))
    try {
      const { data } = await blingFetch('/contatos', {
        method: 'POST',
        body: { ...campos, tipo: tipoDefinido ?? 'J', situacao: 'A', endereco: { geral } },
      })
      id = String(data.id)
    } catch (err) {
      await liberar(trava.ref, err)
      throw err
    }
    await concluir(trava.ref, { clienteId: id })
  }

  await colClientes().doc(String(id)).set({
    apelido:   String(cliente.apelido ?? '').trim().slice(0, 100),
    destaques: limparDestaques(cliente.destaques),
    grupoId:   cliente.grupoId ? exigirIdGrupo(cliente.grupoId) : null,
    tabelaPreco: ['varejo', 'atacado'].includes(cliente.tabelaPreco) ? cliente.tabelaPreco : null,
    atualizadoEm: FieldValue.serverTimestamp(),
  }, { merge: true })
  return detalhe(id)
}

async function alterarSituacao(id, ativo) {
  const situacao = ativo ? 'A' : 'I'
  await blingFetch(`/contatos/${id}/situacoes`, { method: 'PATCH', body: { situacao } })
  await colClientes().doc(String(id)).set({ situacao, sincronizadoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp() }, { merge: true })
  return { id: String(id), situacao }
}

// Cria ou altera um grupo (rede) e define quais clientes (filiais) fazem parte dele
async function salvarGrupo(grupo) {
  const nome = String(grupo?.nome ?? '').trim().slice(0, 100)
  if (!nome) throw new HttpError(400, 'Informe o nome do grupo.')
  const ref = grupo.id ? colGrupos().doc(exigirIdGrupo(grupo.id)) : colGrupos().doc()
  if (grupo.clienteIds !== undefined && !Array.isArray(grupo.clienteIds)) throw new HttpError(400, 'Lista de clientes inválida.')
  const membros = new Set((grupo.clienteIds ?? []).map(exigirIdCliente))
  if (membros.size > 400) throw new HttpError(400, 'No máximo 400 clientes por grupo.')

  const batch = adminDb.batch()
  batch.set(ref, { nome, destaques: limparDestaques(grupo.destaques) }, { merge: true })
  const atuais = await colClientes().where('grupoId', '==', ref.id).get()
  atuais.docs.forEach(d => { if (!membros.has(d.id)) batch.set(d.ref, { grupoId: null, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true }) })
  membros.forEach(id => batch.set(colClientes().doc(id), { grupoId: ref.id, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true }))
  await batch.commit()
  return { id: ref.id, nome, destaques: limparDestaques(grupo.destaques), clienteIds: [...membros] }
}

async function excluirGrupo(id) {
  exigirIdGrupo(id)
  const batch = adminDb.batch()
  const membros = await colClientes().where('grupoId', '==', id).get()
  membros.docs.forEach(d => batch.set(d.ref, { grupoId: null, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true }))
  batch.delete(colGrupos().doc(id))
  await batch.commit()
  return { ok: true }
}

export default rota(['GET', 'POST'], async (req, res) => {
  await exigirAdmin(req)

  if (req.method === 'GET') {
    if (req.query.id) return res.json(await detalhe(exigirIdCliente(req.query.id)))
    // Com ?desde= devolve só os clientes alterados depois disso (economiza leituras do Firestore)
    const agora = Date.now()
    const desde = Number(req.query.desde) || 0
    const consulta = desde ? colClientes().where('atualizadoEm', '>', Timestamp.fromMillis(desde)) : colClientes()
    const [snap, gruposSnap, ultimaEm] = await Promise.all([consulta.get(), colGrupos().get(), ultimaSincronizacao()])
    const clientes = snap.docs.map(d => {
      const { sincronizadoEm: _sincronizadoEm, atualizadoEm: _atualizadoEm, ficha: _ficha, ...dados } = d.data()
      return { id: d.id, ...dados }
    })
    const grupos = gruposSnap.docs.map(d => ({ id: d.id, destaques: [], ...d.data() }))
    return res.json({ clientes, grupos, ultimaSincronizacao: ultimaEm, agora, incremental: !!desde })
  }

  const corpo = req.body
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) throw new HttpError(400, 'Requisição inválida.')
  const { acao } = corpo
  if (acao === 'sincronizar') return res.json(await sincronizarClientes({ completo: corpo.completo === true }))
  if (acao === 'salvar')      return res.json(await salvar(corpo.cliente, { forcar: corpo.forcar === true }))
  if (acao === 'situacao')    return res.json(await alterarSituacao(exigirIdCliente(corpo.id), corpo.ativo === true))
  if (acao === 'grupo_salvar')  return res.json(await salvarGrupo(req.body.grupo))
  if (acao === 'grupo_excluir') return res.json(await excluirGrupo(req.body.id))
  throw new HttpError(400, 'Ação inválida.')
})
