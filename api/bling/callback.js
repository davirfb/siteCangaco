import { adminDb } from '../_lib/firebaseAdmin.js'
import { trocarCodigo } from '../_lib/bling.js'

// O Bling redireciona para cá depois que o usuário autoriza o aplicativo.
export default async function handler(req, res) {
  const voltar = (params) => {
    res.writeHead(302, { Location: `/admin/dashboard?${new URLSearchParams(params)}` })
    res.end()
  }

  // Só códigos vão na URL: o painel mostra um texto fixo para cada um (nada de detalhes internos
  // no histórico do navegador, nem texto que alguém possa forjar num link)
  const { code, state, error } = req.query
  if (error)            return voltar({ bling: 'erro', motivo: 'negado' })
  if (typeof code !== 'string' || typeof state !== 'string' || !/^[a-f0-9]{48}$/.test(state)) {
    return voltar({ bling: 'erro', motivo: 'incompleto' })
  }

  try {
    // Lê e apaga numa transação: o mesmo "state" só pode ser usado uma vez, mesmo com dois retornos ao mesmo tempo
    const ref = adminDb.collection('integracoes_estados').doc(state)
    const pedido = await adminDb.runTransaction(async t => {
      const snap = await t.get(ref)
      if (!snap.exists) return null
      t.delete(ref)
      return snap.data()
    })
    if (!pedido || pedido.expira < Date.now()) {
      return voltar({ bling: 'erro', motivo: 'expirado' })
    }

    await trocarCodigo(code, pedido.email)
    voltar({ bling: 'conectado' })
  } catch (err) {
    console.error(err)
    voltar({ bling: 'erro', motivo: 'falha' })
  }
}
