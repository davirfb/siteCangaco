import { FieldValue } from 'firebase-admin/firestore'
import { rota, exigirAdmin, HttpError } from './_lib/auth.js'
import { adminDb } from './_lib/firebaseAdmin.js'
import { CATEGORIAS, STATUS, TIPOS_OSM, RAIO_MIN_M, RAIO_MAX_M, MAX_RESULTADOS } from '../shared/prospeccao.js'

// Prospecção: estabelecimentos que podem virar clientes. Ficam só no Firestore (o Bling não sabe deles).
// "buscar" consulta o OpenStreetMap (Overpass, gratuito) e registra a consulta em prospeccao_buscas.
export const colProspects = () => adminDb.collection('prospects')
const colBuscas = () => adminDb.collection('prospeccao_buscas')

// Servidores públicos e gratuitos do Overpass (lista em wiki.openstreetmap.org/wiki/Overpass_API).
// Ficam lotados às vezes: se o primeiro falhar, tenta o próximo. Os tempos somados cabem nos 60 s da Vercel.
const SERVIDORES_OVERPASS = [
  { url: 'https://overpass-api.de/api/interpreter', esperaMs: 22000 },
  { url: 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', esperaMs: 25000 },
]

const texto = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
// Campos que o usuário completa à mão (o mapa não informa)
const camposExtras = p => ({ pessoas: texto(p.pessoas, 500), sobre: texto(p.sobre, 2000), contato: texto(p.contato, 300) })

function lerPonto(lat, lng) {
  const a = Number(lat)
  const o = Number(lng)
  if (lat === null || lng === null || !Number.isFinite(a) || !Number.isFinite(o) || Math.abs(a) > 90 || Math.abs(o) > 180) {
    throw new HttpError(400, 'Local inválido no mapa.')
  }
  return { lat: a, lng: o }
}

function exigirIdProspect(id) {
  if (typeof id !== 'string' || !/^[\w-]{1,300}$/.test(id)) throw new HttpError(400, 'Prospect inválido.')
  return id
}

function lerSite(v) {
  const site = texto(v, 300)
  if (site && !/^https?:\/\//i.test(site)) throw new HttpError(400, 'Site inválido: comece com http:// ou https://')
  return site
}

const lerCategoria = c => (Object.hasOwn(CATEGORIAS, c ?? '') ? c : '')

// Tira os campos de data do Firestore (o navegador não precisa e o Timestamp não vira JSON)
const paraTela = (id, { criadoEm: _c, atualizadoEm: _a, ...d }) => ({ id, ...d })

// Uma consulta só para todas as categorias marcadas (os valores vêm de CATEGORIAS, nunca do navegador)
async function osmProximos({ lat, lng }, raio, categorias) {
  const partes = categorias.flatMap(c => CATEGORIAS[c].filtros.map(([chave, valores]) =>
    `nwr["${chave}"~"^(${valores.join('|')})$"](around:${raio},${lat},${lng});`))
  const consulta = `[out:json][timeout:25];(${partes.join('')});out center tags ${MAX_RESULTADOS};`
  for (const { url, esperaMs } of SERVIDORES_OVERPASS) {
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'CangacoProspeccao/1.0' },
        body: new URLSearchParams({ data: consulta }),
        signal: AbortSignal.timeout(esperaMs),
      })
      const dados = resp.ok ? await resp.json().catch(() => null) : null
      if (Array.isArray(dados?.elements)) return dados.elements
      console.warn('overpass recusou', url, resp.status)
    } catch (err) {
      console.warn('overpass sem resposta', url, err.name)
    }
  }
  throw new HttpError(503, 'O OpenStreetMap está ocupado no momento. Aguarde um minuto e tente de novo (ou diminua o raio).')
}

const soUrl = v => (typeof v === 'string' && /^https?:\/\//i.test(v.trim()) ? v.trim().slice(0, 300) : '')

// Categoria do lugar: a primeira (entre as buscadas) cujas etiquetas ele tem
const categoriaDe = (tags, categorias) =>
  categorias.find(c => CATEGORIAS[c].filtros.some(([chave, valores]) => valores.includes(tags[chave]))) ?? ''

function doOsm(e, categorias) {
  const t = e.tags ?? {}
  const categoria = categoriaDe(t, categorias)
  const valor = CATEGORIAS[categoria]?.filtros.map(([chave]) => t[chave]).find(Boolean)
  const rua = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', ')
  return {
    origem: 'osm', osmId: `${e.type}/${e.id}`, categoria,
    nome: texto(t.name || t.brand || '', 150),
    tipoNome: [TIPOS_OSM[valor], t.cuisine?.replace(/;/g, ', ')].filter(Boolean).join(' · '),
    endereco: [rua, t['addr:suburb'], t['addr:city']].filter(Boolean).join(' - ').slice(0, 300),
    lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon,
    telefone: texto(t.phone || t['contact:phone'] || t['contact:mobile'] || t['contact:whatsapp'] || '', 40),
    site: soUrl(t.website || t['contact:website'] || t['contact:instagram'] || t['contact:facebook']),
    horario: texto(t.opening_hours || '', 200),
  }
}

async function buscar(corpo, usuario) {
  const centro = lerPonto(corpo.lat, corpo.lng)
  const raio = Math.round(Number(corpo.raio))
  if (!Number.isFinite(raio) || raio < RAIO_MIN_M || raio > RAIO_MAX_M) {
    throw new HttpError(400, `Raio inválido (de ${RAIO_MIN_M} m a ${RAIO_MAX_M / 1000} km).`)
  }
  const categorias = [...new Set(Array.isArray(corpo.categorias) ? corpo.categorias : [])].filter(c => lerCategoria(c))
  if (!categorias.length) throw new HttpError(400, 'Escolha ao menos um tipo de estabelecimento.')

  const achados = new Map()
  for (const e of await osmProximos(centro, raio, categorias)) {
    const lugar = doOsm(e, categorias)
    const id = `o_${String(e.type).charAt(0)}${e.id}`
    if (/^o_[nwr]\d{1,20}$/.test(id) && Number.isFinite(lugar.lat) && Number.isFinite(lugar.lng) && lugar.categoria) achados.set(id, lugar)
  }

  const ids = [...achados.keys()].slice(0, MAX_RESULTADOS)
  const refs = ids.map(id => colProspects().doc(id))
  const snaps = await Promise.all(refs.map(r => r.get()))
  const batch = adminDb.batch()
  const agora = FieldValue.serverTimestamp()
  const prospects = []
  let novos = 0
  snaps.forEach((snap, i) => {
    const doMapa = achados.get(ids[i])
    if (snap.exists) {
      // Já conhecido: atualiza só o que veio do mapa (status, histórico e anotações ficam)
      batch.set(refs[i], { ...doMapa, atualizadoEm: agora }, { merge: true })
      prospects.push(paraTela(refs[i].id, { ...snap.data(), ...doMapa }))
    } else {
      novos++
      const novo = { ...doMapa, ...camposExtras({}), status: 'novo', historico: [], criadoPor: usuario.email }
      batch.set(refs[i], { ...novo, criadoEm: agora, atualizadoEm: agora })
      prospects.push(paraTela(refs[i].id, novo))
    }
  })
  const registro = { por: usuario.email, lat: centro.lat, lng: centro.lng, raio, categorias, total: ids.length, novos }
  batch.set(colBuscas().doc(), { ...registro, em: agora })
  await batch.commit()
  return { prospects, busca: { ...registro, em: Date.now() } }
}

// Cadastro manual (estabelecimento que não está no mapa) ou edição das anotações
async function salvar(p, usuario) {
  if (!p || typeof p !== 'object') throw new HttpError(400, 'Dados inválidos.')
  const agora = FieldValue.serverTimestamp()

  if (p.id) {
    const ref = colProspects().doc(exigirIdProspect(p.id))
    const snap = await ref.get()
    if (!snap.exists) throw new HttpError(404, 'Este prospect não existe mais.')
    const atual = snap.data()
    const dados = camposExtras(p)
    // Dados do mapa são atualizados a cada busca: só os cadastrados à mão têm nome, local etc. editáveis
    if (atual.origem === 'manual') Object.assign(dados, camposManuais(p))
    await ref.set({ ...dados, atualizadoEm: agora }, { merge: true })
    return paraTela(ref.id, { ...atual, ...dados })
  }

  const ref = colProspects().doc()
  const novo = { origem: 'manual', ...camposManuais(p), ...camposExtras(p), status: 'novo', historico: [], criadoPor: usuario.email }
  await ref.set({ ...novo, criadoEm: agora, atualizadoEm: agora })
  return paraTela(ref.id, novo)
}

function camposManuais(p) {
  const nome = texto(p.nome, 150)
  if (!nome) throw new HttpError(400, 'Informe o nome do estabelecimento.')
  return {
    nome,
    categoria: lerCategoria(p.categoria),
    endereco: texto(p.endereco, 300),
    telefone: texto(p.telefone, 40),
    site: lerSite(p.site),
    ...lerPonto(p.lat, p.lng),
  }
}

// Resultado de um contato: muda o status e guarda no histórico quem, quando e os detalhes da venda
async function registrar(c, usuario) {
  const ref = colProspects().doc(exigirIdProspect(c?.id))
  if (!Object.hasOwn(STATUS, c.status ?? '')) throw new HttpError(400, 'Situação inválida.')
  const entrada = { status: c.status, detalhes: texto(c.detalhes, 2000), por: usuario.email, em: Date.now() }
  return adminDb.runTransaction(async t => {
    const snap = await t.get(ref)
    if (!snap.exists) throw new HttpError(404, 'Este prospect não existe mais.')
    // shortcut: guarda só os 200 últimos contatos no próprio documento; se precisar de mais, mover para uma subcoleção
    const historico = [...(snap.data().historico ?? []), entrada].slice(-200)
    t.set(ref, { status: c.status, historico, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true })
    return { id: ref.id, status: c.status, historico }
  })
}

async function listar() {
  // shortcut: manda todos os prospects de uma vez; com alguns milhares, filtrar pela área visível do mapa
  const [prospects, buscas] = await Promise.all([
    colProspects().get(),
    colBuscas().orderBy('em', 'desc').limit(20).get(),
  ])
  return {
    prospects: prospects.docs.map(d => paraTela(d.id, d.data())),
    buscas: buscas.docs.map(d => {
      const b = d.data()
      return { id: d.id, ...b, em: b.em?.toMillis?.() ?? b.em ?? null }
    }),
  }
}

export default rota(['GET', 'POST'], async (req, res) => {
  const usuario = await exigirAdmin(req)
  if (req.method === 'GET') return res.json(await listar())

  const corpo = req.body
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) throw new HttpError(400, 'Requisição inválida.')
  if (corpo.acao === 'buscar')    return res.json(await buscar(corpo, usuario))
  if (corpo.acao === 'salvar')    return res.json(await salvar(corpo.prospect, usuario))
  if (corpo.acao === 'registrar') return res.json(await registrar(corpo, usuario))
  throw new HttpError(400, 'Ação inválida.')
})
