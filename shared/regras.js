// Regras de negócio que o site (src/) e o servidor (api/) precisam aplicar igual.

// Situações das notas fiscais no Bling
export const NOTA_SITUACAO = {
  1: 'Pendente', 2: 'Cancelada', 3: 'Aguardando recibo', 4: 'Rejeitada', 5: 'Autorizada',
  6: 'Emitida DANFE', 7: 'Registrada', 8: 'Aguardando protocolo', 9: 'Denegada', 10: 'Consulta situação', 11: 'Bloqueada',
}
const AUTORIZADA = [5, 6, 7]
const AGUARDANDO = [3, 8, 10]
const FALHOU     = [2, 4, 9] // cancelada, rejeitada, denegada: pode gerar outra
const BLOQUEADA  = 11        // bloqueada no Bling: precisa ser resolvida lá, não dá para enviar

// Aceitam o código da situação ou a nota inteira ({ situacao })
const codigo = n => Number(n && typeof n === 'object' ? n.situacao : n)
export const notaAutorizada = n => AUTORIZADA.includes(codigo(n))
export const notaAguardando = n => AGUARDANDO.includes(codigo(n))
export const notaFalhou     = n => FALHOU.includes(codigo(n))
export const notaBloqueada  = n => codigo(n) === BLOQUEADA

// Produto aparece no site público se estiver ativo no Catálogo e marcado na página Site.
// Produtos antigos (sem o campo exibirNoSite) continuam aparecendo.
// Aceita boolean ou texto ("false") por segurança contra dados gravados à mão.
const desligado = v => v === false || v === 'false' || v === 0
export const visivelNoSite = p => !!p && !desligado(p.ativo) && !desligado(p.exibirNoSite)

// Id numérico do Bling (vem do navegador): só dígitos
export const idBlingValido = id => /^\d{1,20}$/.test(String(id ?? ''))

// Ações aceitas por /api/pedidos (o painel usa as mesmas constantes)
export const ACAO_PEDIDO = {
  criar: 'criar',
  editar: 'editar',
  situacao: 'situacao',
  sincronizar: 'sincronizar',
  detalhes: 'detalhes',
  notaGerar: 'nota_gerar',
  notaEnviar: 'nota_enviar',
  notaConsultar: 'nota_consultar',
  orcamentoSalvar: 'orcamento_salvar',
  orcamentoExcluir: 'orcamento_excluir',
}
