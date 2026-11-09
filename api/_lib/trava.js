import { adminDb } from './firebaseAdmin.js'
import { HttpError } from './auth.js'

// Travas para ações no Bling que não podem acontecer duas vezes (criar pedido, gerar nota).
// A trava é gravada ANTES de chamar o Bling. Assim, um segundo envio igual (clique duplo,
// duas abas, fila offline, conexão que caiu no meio) encontra a trava e não repete a ação.

// Uma função da Vercel dura no máximo 60 s (vercel.json). Passado isso, quem gravou a trava já parou.
export const TRAVA_VALIDADE_MS = 90 * 1000

const colOperacoes = () => adminDb.collection('operacoes')
const JA_EXISTE = 6 // código gRPC ALREADY_EXISTS

// 409 com a marca que o painel entende: 'emAndamento' (tente de novo em instantes)
// ou 'incerto' (o usuário precisa conferir no Bling antes de forçar)
function erroTrava(msg, marca) {
  const e = new HttpError(409, msg)
  e[marca] = true
  return e
}

// O Bling recusou de forma clara (4xx): nada foi criado lá, então pode tentar de novo.
// Erro de rede, 5xx ou tempo esgotado: não dá para saber se foi criado.
export const blingRecusou = err => err?.blingRecusou === true || (Number(err?.status) >= 400 && Number(err?.status) < 500)

/**
 * Reserva uma operação única. Devolve:
 * - { reservado: true, ref }       → pode chamar o Bling; depois use concluir() ou liberar()
 * - { reservado: false, dados }    → já foi concluída antes (dados = o que concluir() gravou)
 * Lança 409 se outra chamada está em andamento, ou se a anterior parou no meio (resultado incerto).
 * Com forcar=true, assume uma operação INCERTA (o usuário conferiu que ela não chegou ao Bling).
 * Forçar nunca passa por cima de uma operação ainda em andamento.
 */
export async function reservar(id, { forcar = false, msgAndamento, msgIncerto }) {
  const ref = colOperacoes().doc(id)
  // Caminho comum (primeira vez): create() falha sozinho se outra chamada criou antes
  try {
    await ref.create({ em: Date.now(), estado: 'andamento' })
    return { reservado: true, ref }
  } catch (err) {
    if (err?.code !== JA_EXISTE) throw err
  }
  // Já existe: ler e assumir numa transação, para dois "forçar" ao mesmo tempo não passarem juntos
  return adminDb.runTransaction(async t => {
    const dados = (await t.get(ref)).data() ?? {}
    if (dados.concluida) return { reservado: false, dados }
    const incerta = dados.estado === 'incerta' || Date.now() - Number(dados.em || 0) >= TRAVA_VALIDADE_MS
    if (!incerta) throw erroTrava(msgAndamento, 'emAndamento')
    if (!forcar) throw erroTrava(msgIncerto, 'incerto')
    t.set(ref, { em: Date.now(), estado: 'andamento', forcadoEm: Date.now() })
    return { reservado: true, ref }
  })
}

export const concluir = (ref, dados) => ref.set({ ...dados, concluida: true, estado: 'concluida', em: Date.now() })

// Depois de um erro: se o Bling recusou, apaga a trava (pode tentar de novo).
// Senão, marca como incerta: o próximo envio pede para o usuário conferir antes.
export async function liberar(ref, err) {
  try {
    if (blingRecusou(err)) await ref.delete()
    else await ref.set({ em: Date.now(), estado: 'incerta', erro: String(err?.message ?? '').slice(0, 500) })
  } catch (falha) {
    // Se não deu para gravar, a trava continua "em andamento" e vence sozinha em 90 s
    console.error('trava: não foi possível liberar', ref.id, falha)
  }
}
