// Firestore e Auth em memória: o suficiente para testar as funções de api/ sem internet.
import { randomUUID } from 'node:crypto'

export function criarFirestoreFalso() {
  const dados = new Map()
  let fila = Promise.resolve()
  const col = nome => { if (!dados.has(nome)) dados.set(nome, new Map()); return dados.get(nome) }
  const copia = v => (v === undefined ? undefined : structuredClone(v))
  const campo = (obj, caminho) => caminho.split('.').reduce((a, k) => a?.[k], obj)

  function mesclar(atual, novo) {
    const out = { ...atual }
    for (const [k, v] of Object.entries(novo)) {
      const ehObjeto = x => x && typeof x === 'object' && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype
      out[k] = ehObjeto(v) && ehObjeto(atual[k]) ? mesclar(atual[k], v) : v
    }
    return out
  }

  // Valores "especiais" do Firebase (serverTimestamp, delete) viram algo simples
  const normalizar = obj => JSON.parse(JSON.stringify(obj, (_, v) => (v && typeof v === 'object' && v.constructor?.name?.includes('Transform') ? Date.now() : v)))

  function docRef(nome, id) {
    const ref = {
      id: String(id),
      get ref() { return ref },
      async get() {
        const d = col(nome).get(ref.id)
        return { id: ref.id, ref, exists: d !== undefined, data: () => copia(d) }
      },
      async set(novo, opcoes = {}) {
        const atual = col(nome).get(ref.id)
        const limpo = normalizar(novo)
        col(nome).set(ref.id, opcoes.merge && atual ? mesclar(atual, limpo) : limpo)
      },
      async create(novo) {
        if (col(nome).has(ref.id)) { const e = new Error('ALREADY_EXISTS'); e.code = 6; throw e }
        col(nome).set(ref.id, normalizar(novo))
      },
      async delete() { col(nome).delete(ref.id) },
    }
    return ref
  }

  function consulta(nome, filtros = [], limite = Infinity, ordem = null) {
    return {
      where: (c, op, v) => consulta(nome, [...filtros, [c, op, v]], limite, ordem),
      limit: n => consulta(nome, filtros, n, ordem),
      orderBy: (c, dir = 'asc') => consulta(nome, filtros, limite, [c, dir]),
      async get() {
        const docs = [...col(nome).entries()]
          .filter(([, d]) => filtros.every(([c, op, v]) => (op === '==' ? campo(d, c) === v : true)))
          .sort(([, a], [, b]) => (ordem ? (campo(a, ordem[0]) > campo(b, ordem[0]) ? 1 : -1) * (ordem[1] === 'desc' ? -1 : 1) : 0))
          .slice(0, limite)
          .map(([id, d]) => ({ id, ref: docRef(nome, id), exists: true, data: () => copia(d) }))
        return { empty: !docs.length, docs, size: docs.length }
      },
    }
  }

  const adminDb = {
    collection: nome => ({ doc: id => docRef(nome, id ?? randomUUID()), ...consulta(nome) }),
    batch() {
      const ops = []
      return {
        set: (ref, d, o) => ops.push(() => ref.set(d, o)),
        delete: ref => ops.push(() => ref.delete()),
        async commit() { for (const op of ops) await op() },
      }
    },
    // Transações rodam uma de cada vez, como o Firestore garante (uma espera a outra terminar)
    runTransaction(fn) {
      const vez = fila.then(() => fn({ get: ref => ref.get(), set: (ref, d, o) => ref.set(d, o), delete: ref => ref.delete() }))
      fila = vez.catch(() => {})
      return vez
    },
  }

  return { adminDb, dados, ler: (nome, id) => copia(col(nome).get(String(id))), limpar: () => dados.clear() }
}

// Usuários de teste por token: { token: { email, email_verified } }
export function criarAuthFalso(usuarios) {
  return {
    async verifyIdToken(token) {
      const u = usuarios[token]
      if (!u) throw new Error('token inválido')
      return u
    },
  }
}

// req/res mínimos no formato da Vercel
export function chamar(handler, { method = 'POST', token, body, query = {}, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200, headers: {}, corpo: undefined,
      status(c) { this.statusCode = c; return this },
      setHeader(k, v) { this.headers[k.toLowerCase()] = v },
      json(d) { this.corpo = d; resolve(this); return this },
      end() { resolve(this); return this },
      writeHead(c, h) { this.statusCode = c; Object.assign(this.headers, h); return this },
    }
    const req = {
      method, body, query,
      headers: { ...(token && { authorization: `Bearer ${token}` }), ...headers },
    }
    Promise.resolve(handler(req, res)).catch(reject)
  })
}
