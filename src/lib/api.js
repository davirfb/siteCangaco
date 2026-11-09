import { auth } from './firebase.js'
import { MSG_MANUTENCAO, avisarManutencao } from './manutencao.js'

const MSG_OFFLINE = 'Sem internet. Esta ação precisa de conexão.'
export { MSG_MANUTENCAO, avisarManutencao }

function erroOffline() {
  const err = new Error(MSG_OFFLINE)
  err.offline = true
  return err
}

// Chama as funções do servidor (/api/...) enviando o token do admin logado.
export async function api(caminho, { method = 'GET', body } = {}) {
  if (!navigator.onLine) throw erroOffline()

  // Ao recarregar a página o Firebase ainda está restaurando a sessão: espera terminar
  await auth.authStateReady()
  const user = auth.currentUser
  if (!user) throw new Error('Faça login novamente.')

  let token, resp
  try {
    token = await user.getIdToken()
    resp = await fetch(`/api${caminho}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch (err) {
    // Falha de rede (sem internet ou conexão caiu no meio)
    if (!navigator.onLine || err instanceof TypeError || err?.code === 'auth/network-request-failed') throw erroOffline()
    throw err
  }

  const dados = await resp.json().catch(() => null)
  // Tempo esgotado (a função passou de 60 s): não é manutenção. Num envio, a ação pode ter acontecido.
  if (resp.status === 504 && !dados?.erro) {
    const err = new Error(method === 'GET'
      ? 'O servidor demorou demais para responder. Tente de novo.'
      : 'O servidor demorou demais para responder e não dá para saber se a ação foi concluída. Confira a lista (ou o Bling) antes de tentar de novo.')
    err.tempoEsgotado = true
    throw err
  }
  if (resp.status === 503 || dados?.manutencao || (resp.status >= 500 && !dados?.erro)) {
    avisarManutencao(true)
    const err = new Error(MSG_MANUTENCAO)
    err.manutencao = true
    throw err
  }
  if (resp.ok) avisarManutencao(false)
  if (!resp.ok) {
    // Pedido excluído direto no Bling: as telas de pedidos recarregam e ele some
    if (dados?.excluido) window.dispatchEvent(new Event('cangaco:pedidosMudaram'))
    const err = new Error(dados?.erro || `Erro ${resp.status} no servidor.`)
    err.status = resp.status
    err.excluido = !!dados?.excluido
    err.emAndamento = !!dados?.emAndamento // a mesma ação já está rodando: tente de novo em instantes
    err.incerto = !!dados?.incerto         // a anterior parou no meio: o usuário precisa conferir
    err.dados = dados                      // campos extras do servidor (ex.: documentoRepetido)
    throw err
  }
  return dados
}
