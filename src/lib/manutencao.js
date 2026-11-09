// Aviso de manutenção (faixa no topo). Fica separado de api.js para o site público
// poder usar sem carregar o Firebase.
export const MSG_MANUTENCAO = 'Sistema em manutenção. Tente novamente em alguns minutos.'

export function avisarManutencao(ativa) {
  window.dispatchEvent(new CustomEvent('cangaco:manutencao', { detail: ativa }))
}
