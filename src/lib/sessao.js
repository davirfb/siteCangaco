import { signOut } from 'firebase/auth'
import { terminate, clearIndexedDbPersistence } from 'firebase/firestore'
import { auth, db } from './firebase.js'
import { limparCacheDados } from './dados.js'
import { lerFila, limparFila } from './filaOffline.js'
import { desativarNotificacoes, ativadoNesteAparelho } from './notificacoes.js'
import { temPedidoEmMontagem, PREFIXO_CRIAR_PEDIDO } from './criarPedido.js'

// Prefixos do que o painel guarda neste aparelho (rascunhos, telas abertas, filtros)
const PREFIXOS_PAINEL = ['rascunho:', 'admin:']

function apagarDoAparelho(prefixos) {
  try {
    Object.keys(localStorage)
      .filter(k => prefixos.some(p => k.startsWith(p)))
      .forEach(k => localStorage.removeItem(k))
  } catch { /* armazenamento bloqueado: nada a apagar */ }
}

// Quantos itens da fila offline seriam perdidos ao sair (para avisar antes)
export const itensNaoEnviados = () => lerFila().length

// Cadastros com edição em andamento: qualquer rascunho (todo formulário do painel usa o prefixo
// "rascunho:"), menos o do Criar Pedido, que é conferido à parte. Formulários novos entram sozinhos.
const ehRascunhoDeCadastro = chave => chave.startsWith('rascunho:') && !chave.startsWith(PREFIXO_CRIAR_PEDIDO)

// O que seria perdido ao sair, em texto para o aviso (vazio se nada)
export function perdasAoSair() {
  const perdas = []
  const fila = itensNaoEnviados()
  if (fila) perdas.push(`${fila} pedido(s)/orçamento(s) ainda não enviados`)
  if (temPedidoEmMontagem()) perdas.push('o pedido que está sendo montado no Criar Pedido')
  let cadastros = false
  try { cadastros = Object.keys(localStorage).some(ehRascunhoDeCadastro) }
  catch { /* armazenamento bloqueado: nada guardado */ }
  if (cadastros) perdas.push('um cadastro aberto e não salvo')
  return perdas
}

/**
 * Sai da conta e apaga deste aparelho tudo o que é do painel: listas de clientes e pedidos,
 * fila offline, rascunhos, cópia do Firestore (IndexedDB) e o registro de notificações.
 * Assim, num aparelho compartilhado, o próximo usuário não vê nem envia nada do anterior.
 */
export async function sairDaConta() {
  // Para de receber avisos deste painel neste aparelho (precisa da sessão: vem antes do signOut)
  if (ativadoNesteAparelho()) await desativarNotificacoes().catch(err => console.warn('desativar notificações', err))
  const limparTudo = () => { limparCacheDados(); limparFila(); apagarDoAparelho(PREFIXOS_PAINEL) }
  limparTudo()
  await signOut(auth)
  // De novo: uma tela ainda aberta pode ter gravado o rascunho entre a limpeza e o signOut
  limparTudo()
  try {
    await terminate(db)
    await clearIndexedDbPersistence(db)
  } catch (err) {
    console.warn('Não foi possível apagar a cópia local do Firestore', err)
  }
}
