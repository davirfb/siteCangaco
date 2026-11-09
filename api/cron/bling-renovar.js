import { timingSafeEqual } from 'node:crypto'
import { lerConexao, renovar } from '../_lib/bling.js'
import { sincronizarClientes } from '../_lib/clientes.js'
import { sincronizarPedidos } from '../_lib/pedidos.js'

// Rotina diária (vercel.json → crons): renova os tokens para a conexão não expirar
// por falta de uso (o refresh token do Bling vale 30 dias) e sincroniza clientes e pedidos.
// A Vercel envia "Authorization: Bearer <CRON_SECRET>". Sem a variável configurada,
// recusa tudo (antes, "Bearer undefined" passava).
function autorizado(header) {
  const segredo = process.env.CRON_SECRET
  if (!segredo || segredo.length < 16) return false
  const esperado = Buffer.from(`Bearer ${segredo}`)
  const recebido = Buffer.from(String(header ?? ''))
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado)
}

export default async function handler(req, res) {
  if (!process.env.CRON_SECRET) console.error('CRON_SECRET não configurado na Vercel: rotina diária bloqueada.')
  if (!autorizado(req.headers.authorization)) {
    return res.status(401).json({ erro: 'Não autorizado.' })
  }
  try {
    if (!await lerConexao()) return res.json({ ok: true, conectado: false })
    await renovar()
    const clientes = await sincronizarClientes()
    const pedidos  = await sincronizarPedidos()
    res.json({ ok: true, conectado: true, clientes: clientes.total, pedidos: pedidos.total })
  } catch (err) {
    console.error(err)
    res.status(500).json({ erro: 'Falha na rotina diária. Veja os logs da Vercel.' })
  }
}
