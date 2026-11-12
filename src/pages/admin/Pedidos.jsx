import { useState, useEffect } from 'react'
import { api } from '../../lib/api.js'
import { obterClientes, obterPedidos, obterFormasPagamento } from '../../lib/dados.js'
import { useRascunho } from '../../hooks/useRascunho.js'
import { useEvento } from '../../hooks/useEvento.js'
import {
  formatarDocumento, nomeExibicao, destaquesDoCliente,
} from '../../lib/clientes.js'
import { gerarPedidoPDF, gerarPedidosPDF, gerarResumoProducaoPDF } from '../../utils/gerarPDF.js'
import { abrirNoCriarPedido, clienteParaPedido } from '../../lib/criarPedido.js'
import { BadgeNota, FluxoNota } from './NotaFiscal.jsx'
import { SITUACAO_COR, Chips, ModalConcluir, ModalPedido, FiltroClientes } from './ModaisPedido.jsx'
import { somarProducao, prazoEmDias, comFardos, ordemPedidos as ordem } from '../../lib/pedidos.js'
import { brl, dataBR, dataISO as hojeISO, dataHoraBR, semAcento } from '../../../shared/formato.js'
import { ACAO_PEDIDO as ACAO } from '../../../shared/regras.js'
import { inputCls } from '../../components/estilos.js'


/* ── Seção Pedidos ── */
export default function SecaoPedidos({ showToast, irPara, produtos = [] }) {
  const [pedidos,    setPedidos]    = useState([])
  const [orcamentos, setOrcamentos] = useState([])
  const [clientes,   setClientes]   = useState([])
  const [grupos,     setGrupos]     = useState([])
  const [formas,     setFormas]     = useState([])
  const [ultimaSync, setUltimaSync] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [sincronizando, setSincronizando] = useState(false)
  const [gerandoPDF, setGerandoPDF] = useState('')

  const [aba,      setAba]      = useRascunho('admin:pedidos:aba', 'abertos')
  const [busca,    setBusca]    = useRascunho('admin:pedidos:busca', '')
  const [filtroCli, setFiltroCli] = useRascunho('admin:pedidos:clientes', [])
  // Período do Histórico: vazio = padrão (últimos 30 dias até hoje), recalculado todo dia.
  // Só fica salvo o que o usuário escolher de propósito.
  const [deEscolhido,  setDe]  = useRascunho('admin:pedidos:periodoDe', '')
  const [ateEscolhido, setAte] = useRascunho('admin:pedidos:periodoAte', '')
  const de  = deEscolhido  || hojeISO(-30)
  const ate = ateEscolhido || hojeISO()
  const periodoPadrao = !deEscolhido && !ateEscolhido
  const [filtroSit, setFiltroSit] = useRascunho('admin:pedidos:situacao', 'todos')
  const [verConvertidos, setVerConvertidos] = useRascunho('admin:pedidos:convertidos', false)
  const [selecionados, setSelecionados] = useRascunho('admin:pedidos:selecionados', [])
  const [detalheId, setDetalheId] = useRascunho('admin:pedidos:detalhe', null)
  const [concluirId, setConcluirId] = useState(null)
  const [fluxoNota, setFluxoNota]   = useState(null)

  async function carregar() {
    const r = await obterPedidos()
    setPedidos(r.pedidos)
    setOrcamentos(r.orcamentos)
    setUltimaSync(r.ultimaSincronizacao)
    return r
  }

  // Algum pedido foi excluído no Bling: recarrega (ele vem marcado e sai da lista)
  const recarregar = useEvento(() => { carregar().catch(err => showToast(err.message, 'error')) })
  useEffect(() => {
    window.addEventListener('cangaco:pedidosMudaram', recarregar)
    return () => window.removeEventListener('cangaco:pedidosMudaram', recarregar)
  }, [recarregar])

  async function sincronizar({ completo = false, silencioso = false } = {}) {
    setSincronizando(true)
    try {
      const r = await api('/pedidos', { method: 'POST', body: { acao: ACAO.sincronizar, completo } })
      await carregar()
      if (!silencioso) showToast(r.total ? `${r.total} pedido(s) atualizado(s) do Bling.` : 'Pedidos já estão em dia.')
    } catch (err) { showToast(err.message, 'error') }
    finally { setSincronizando(false) }
  }

  const carregarAoAbrir = useEvento(async () => {
      try {
        const [r] = await Promise.all([
          carregar(),
          obterClientes().then(c => { setClientes(c.clientes); setGrupos(c.grupos ?? []) }),
        ])
        setCarregando(false)
        obterFormasPagamento().then(setFormas).catch(err => console.warn('formas de pagamento', err))
        if (!r.ultimaSincronizacao) await sincronizar({ completo: true })
        else if (Date.now() - r.ultimaSincronizacao > 30 * 60 * 1000) await sincronizar({ silencioso: true })
      } catch (err) { showToast(err.message, 'error'); setCarregando(false) }
  })
  useEffect(() => { carregarAoAbrir() }, [carregarAoAbrir])

  // Nome, grupo e destaques do cliente de um pedido (dados do site)
  function infoCliente(p) {
    const c = clientes.find(x => x.id === p.cliente?.id)
    const base = c ?? { nome: p.cliente?.nome ?? '', apelido: p.cliente?.apelido ?? '', grupoId: p.cliente?.grupoId ?? null }
    return {
      nome: nomeExibicao(base) || p.cliente?.nome || '—',
      apelido: base.apelido,
      grupo: base.grupoId ? grupos.find(g => g.id === base.grupoId)?.nome : null,
      destaques: c ? destaquesDoCliente(c, grupos) : [],
      celular: c?.celular || c?.telefone || '',
    }
  }

  const textoBusca = p => {
    const i = infoCliente(p)
    return semAcento(`${p.numero ?? ''} ${i.nome} ${p.cliente?.nome ?? ''} ${i.grupo ?? ''} ${p.cliente?.numeroDocumento ?? ''}`)
  }
  const termo = semAcento(busca).trim()
  const passaFiltros = p =>
    (!termo || textoBusca(p).includes(termo)) &&
    (!filtroCli.length || filtroCli.includes(p.cliente?.id))

  const abertos = pedidos.filter(p => p.situacao === 'aberto' && passaFiltros(p)).sort(ordem)
  const historico = pedidos
    .filter(p => passaFiltros(p) && (!de || String(p.data ?? '') >= de) && (!ate || String(p.data ?? '') <= ate))
    .filter(p => filtroSit === 'todos' || p.situacao === filtroSit)
    .sort((a, b) => ordem(b, a))
  const orcs = orcamentos
    .filter(o => verConvertidos || !o.convertidoEm)
    .filter(o => (!termo || semAcento(`${o.cliente?.nome ?? ''} ${o.cliente?.apelido ?? ''}`).includes(termo)) &&(!filtroCli.length || filtroCli.includes(o.cliente?.id)))
    .sort((a, b) => (b.atualizadoEm ?? 0) - (a.atualizadoEm ?? 0))
  const qtdAbertos = pedidos.filter(p => p.situacao === 'aberto').length
  const qtdOrcs = orcamentos.filter(o => !o.convertidoEm).length

  const visiveis = aba === 'abertos' ? abertos : historico
  const selSet = new Set(selecionados)
  const todosSel = visiveis.length > 0 && visiveis.every(p => selSet.has(p.id))
  const alternarSel = id => setSelecionados(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])

  function atualizarPedido(p) { setPedidos(prev => prev.map(x => x.id === p.id ? { ...x, ...p } : x)) }

  // Resumo de produção: soma a quantidade de cada produto em todos os pedidos em aberto
  async function pdfProducao() {
    if (!abertos.length) return
    setGerandoPDF('producao')
    try {
      const { pedidos: todos } = await api('/pedidos', { method: 'POST', body: { acao: ACAO.detalhes, ids: abertos.map(p => p.id) } })
      if (todos.some(p => p.excluido)) window.dispatchEvent(new Event('cangaco:pedidosMudaram'))
      const completos = todos.filter(p => !p.excluido)
      completos.forEach(atualizarPedido)

      gerarResumoProducaoPDF({
        produtos: somarProducao(completos, produtos),
        pedidos: completos
          .sort((a, b) => String(a.dataPrevista ?? a.data ?? '').localeCompare(String(b.dataPrevista ?? b.data ?? '')) || (a.numero ?? 0) - (b.numero ?? 0))
          .map(p => {
            const i = infoCliente(p)
            return { numero: p.numero, entrega: p.dataPrevista || p.data, cliente: i.nome, destaques: i.destaques, total: p.total }
          }),
        descricao: filtroCli.length ? 'Pedidos em aberto (clientes filtrados)' : 'Pedidos em aberto',
      })
    } catch (err) { showToast(err.message, 'error') }
    finally { setGerandoPDF('') }
  }

  async function pdfPedidos(lista, descricao, arquivo) {
    if (!lista.length) { showToast('Nenhum pedido para gerar o PDF.', 'error'); return }
    setGerandoPDF(arquivo)
    try {
      const { pedidos: todos } = await api('/pedidos', { method: 'POST', body: { acao: ACAO.detalhes, ids: lista.map(p => p.id) } })
      // Pedidos que não existem mais no Bling saem da lista e do PDF
      if (todos.some(p => p.excluido)) window.dispatchEvent(new Event('cangaco:pedidosMudaram'))
      const completos = todos.filter(p => !p.excluido)
      lista = lista.filter(p => completos.some(c => c.id === p.id))
      completos.forEach(atualizarPedido)
      const porId = Object.fromEntries(completos.map(p => [p.id, p]))
      gerarPedidosPDF(lista.map(p => {
        const c = porId[p.id] ?? p
        return {
          cliente: infoCliente(c).nome, cnpj: formatarDocumento(c.cliente?.numeroDocumento), itens: comFardos(c.itens, produtos),
          total: c.total, obs: c.obs, numero: c.numero, data: c.data, situacao: c.situacaoNome, titulo: 'PEDIDO',
        }
      }), { descricao, arquivo })
    } catch (err) { showToast(err.message, 'error') }
    finally { setGerandoPDF('') }
  }

  function pdfOrcamento(o) {
    gerarPedidoPDF({
      cliente: nomeExibicao(o.cliente) || o.cliente?.nome, cnpj: formatarDocumento(o.cliente?.numeroDocumento),
      itens: comFardos(o.itens, produtos), total: o.total, obs: o.obs, titulo: 'ORÇAMENTO',
      data: o.atualizadoEm ? hojeISO(0, o.atualizadoEm) : undefined,
    })
  }

  function editarPedido(p) {
    const c = clientes.find(x => x.id === p.cliente?.id)
    const abriu = abrirNoCriarPedido({
      cliente: clienteParaPedido(c ?? { id: p.cliente?.id, nome: p.cliente?.nome, numeroDocumento: p.cliente?.numeroDocumento }),
      itens: (p.itens ?? []).map(it => ({ ...it, produtoId: it.produtoId ?? null })),
      obs: p.obs, formaPagamentoId: p.parcelas?.[0]?.formaPagamentoId ?? p.formaPagamentoId,
      prazoDias: prazoEmDias(p),
      dataEntrega: p.dataPrevista, editandoId: p.id, editandoNumero: p.numero,
    })
    if (!abriu) return
    setDetalheId(null)
    irPara('pedidos')
  }

  // comoBase: usa um orçamento já convertido para montar um pedido NOVO (pedido repetido do mesmo cliente)
  function abrirOrcamento(o, { comoBase = false } = {}) {
    const abriu = abrirNoCriarPedido({
      cliente: o.cliente?.id ? clienteParaPedido(clientes.find(x => x.id === o.cliente.id) ?? o.cliente) : null,
      clienteNome: o.cliente?.nome, itens: o.itens, obs: o.obs, formaPagamentoId: o.formaPagamentoId,
      prazoDias: o.prazoDias, dataEntrega: comoBase ? undefined : o.dataEntrega, tabela: o.tabela,
      // Chave fixa por orçamento: converter o mesmo orçamento duas vezes (ou em duas abas)
      // devolve o pedido já criado em vez de criar outro no Bling. Como base, é um pedido novo.
      ...(comoBase ? {} : { orcamentoId: o.id, chave: `orcamento-${o.id}` }),
    })
    if (abriu) irPara('pedidos')
  }

  async function excluirOrcamento(o) {
    if (!window.confirm(`Excluir o orçamento de "${nomeExibicao(o.cliente) || o.cliente?.nome}"?`)) return
    try {
      await api('/pedidos', { method: 'POST', body: { acao: ACAO.orcamentoExcluir, id: o.id } })
      setOrcamentos(prev => prev.filter(x => x.id !== o.id))
      showToast('Orçamento excluído.')
    } catch (err) { showToast(err.message, 'error') }
  }

  const detalhe = pedidos.find(p => p.id === detalheId)
  const tabCls = sel => `px-3 py-2 rounded-lg text-sm font-semibold cursor-pointer border-none transition-colors whitespace-nowrap ${sel ? 'bg-primary text-white' : 'bg-white text-text-dark hover:bg-gray-100'}`
  const btnSec = 'flex items-center gap-2 bg-white border-2 border-primary text-primary px-3 py-2 rounded-lg font-semibold text-sm hover:bg-primary hover:text-white transition-colors cursor-pointer disabled:opacity-50'
  const spin = nome => gerandoPDF === nome ? 'fa-spinner fa-spin' : 'fa-file-pdf'

  return (
    <>
      <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-bold text-text-dark">Pedidos</h2>
          <p className="text-sm text-gray-400 mt-0.5">{qtdAbertos} em aberto · sincronizado com o Bling em {dataHoraBR(ultimaSync)}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <button onClick={() => sincronizar()} disabled={sincronizando} className={btnSec}>
            <i className={`fas fa-sync-alt ${sincronizando ? 'fa-spin' : ''}`}></i>
            <span className="hidden sm:inline">{sincronizando ? 'Sincronizando…' : 'Sincronizar'}</span>
          </button>
          {/* Relê todos os pedidos do Bling (corrige pedidos faltando ou desatualizados) */}
          <button onClick={() => { if (window.confirm('Fazer a sincronização completa? Todos os pedidos serão relidos do Bling (pode levar até 1 minuto).')) sincronizar({ completo: true }) }}
                  disabled={sincronizando}
                  className="text-xs text-gray-400 hover:text-primary cursor-pointer bg-transparent border-none disabled:opacity-50">
            Sincronização completa
          </button>
        </div>
      </div>

      <div className="flex gap-1 bg-gray-100 p-1 rounded-xl w-fit mb-4 overflow-x-auto max-w-full">
        <button onClick={() => setAba('abertos')} className={tabCls(aba === 'abertos')}>Em aberto ({qtdAbertos})</button>
        <button onClick={() => setAba('historico')} className={tabCls(aba === 'historico')}>Histórico</button>
        <button onClick={() => setAba('orcamentos')} className={tabCls(aba === 'orcamentos')}>Orçamentos ({qtdOrcs})</button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 mb-3">
        <div className="relative flex-1">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nº, cliente, grupo ou CNPJ" className={inputCls + ' pl-9'} />
        </div>
        <FiltroClientes clientes={clientes} grupos={grupos} valor={filtroCli} onChange={setFiltroCli} />
      </div>

      {aba === 'historico' && (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <label className="text-xs text-gray-500">De</label>
          <input type="date" value={de} onChange={e => setDe(e.target.value)} className="px-2 py-1.5 border-2 border-gray-200 rounded-lg text-sm bg-white" />
          <label className="text-xs text-gray-500">até</label>
          <input type="date" value={ate} onChange={e => setAte(e.target.value)} className="px-2 py-1.5 border-2 border-gray-200 rounded-lg text-sm bg-white" />
          {periodoPadrao
            ? <span className="text-xs text-gray-400">(últimos 30 dias)</span>
            : <button onClick={() => { setDe(''); setAte('') }} className="text-xs font-semibold text-primary hover:underline cursor-pointer bg-transparent border-none">Voltar para os últimos 30 dias</button>}
          <select value={filtroSit} onChange={e => setFiltroSit(e.target.value)} className="px-2 py-1.5 border-2 border-gray-200 rounded-lg text-sm bg-white">
            <option value="todos">Todas as situações</option>
            <option value="aberto">Em aberto</option>
            <option value="concluido">Concluídos (Atendido)</option>
            <option value="cancelado">Cancelados</option>
          </select>
        </div>
      )}

      {aba !== 'orcamentos' && (
        <div className="flex flex-wrap gap-2 mb-4">
          {selecionados.length > 0 && (
            <button onClick={() => pdfPedidos(pedidos.filter(p => selSet.has(p.id)).sort(ordem), 'Pedidos selecionados', 'pedidos-selecionados')}
                    disabled={!!gerandoPDF} className={btnSec}>
              <i className={`fas ${spin('pedidos-selecionados')}`}></i> PDF dos selecionados ({selecionados.length})
            </button>
          )}
          {aba === 'abertos' && (
            <button onClick={pdfProducao} disabled={!!gerandoPDF || !abertos.length} className={btnSec}>
              <i className={`fas ${spin('producao')}`}></i> Resumo de produção (PDF)
            </button>
          )}
          {aba === 'historico' && (
            <button onClick={() => pdfPedidos(historico.filter(p => p.situacao === 'concluido').sort(ordem), `Pedidos finalizados (${dataBR(de)} a ${dataBR(ate)})`, 'pedidos-finalizados')}
                    disabled={!!gerandoPDF || !historico.some(p => p.situacao === 'concluido')} className={btnSec}>
              <i className={`fas ${spin('pedidos-finalizados')}`}></i> PDF dos finalizados
            </button>
          )}
          {filtroCli.length > 0 && (
            <button onClick={() => pdfPedidos([...visiveis].sort(ordem), 'Pedidos dos clientes selecionados', 'pedidos-por-cliente')}
                    disabled={!!gerandoPDF || !visiveis.length} className={btnSec}>
              <i className={`fas ${spin('pedidos-por-cliente')}`}></i> PDF dos clientes selecionados
            </button>
          )}
          {selecionados.length > 0 && (
            <button onClick={() => setSelecionados([])} className="text-sm text-gray-500 hover:text-primary cursor-pointer bg-transparent border-none">Limpar seleção</button>
          )}
        </div>
      )}

      {(carregando || (sincronizando && !pedidos.length)) && (
        <div className="flex flex-col items-center justify-center py-20 text-primary gap-3">
          <i className="fas fa-spinner fa-spin text-4xl"></i>
          <p>{sincronizando ? 'Importando pedidos do Bling…' : 'Carregando pedidos…'}</p>
        </div>
      )}

      {/* Pedidos */}
      {!carregando && aba !== 'orcamentos' && (
        visiveis.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-3">
            <i className="fas fa-clipboard-list text-5xl"></i>
            <p>{aba === 'abertos' ? 'Nenhum pedido em aberto.' : 'Nenhum pedido neste período.'}</p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 divide-y divide-gray-100">
            <label className="flex items-center gap-3 px-4 py-2 text-xs text-gray-500 cursor-pointer">
              <input type="checkbox" checked={todosSel} className="accent-[#d2691e]"
                     onChange={() => setSelecionados(todosSel ? selecionados.filter(id => !visiveis.some(p => p.id === id)) : [...new Set([...selecionados, ...visiveis.map(p => p.id)])])} />
              Selecionar todos ({visiveis.length}) · total {brl(visiveis.reduce((a, p) => a + Number(p.total || 0), 0))}
            </label>
            {visiveis.map(p => {
              const i = infoCliente(p)
              return (
                <div key={p.id} className="flex items-center gap-3 px-4 py-3 hover:bg-orange-50/40">
                  <input type="checkbox" checked={selSet.has(p.id)} onChange={() => alternarSel(p.id)} className="accent-[#d2691e] w-4 h-4 shrink-0" />
                  <button onClick={() => setDetalheId(p.id)} className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer bg-transparent border-none p-0">
                    <div className="w-14 shrink-0">
                      <p className="text-sm font-bold text-text-dark">nº {p.numero ?? '—'}</p>
                      <p className="text-[11px] text-gray-400">{dataBR(p.data)}</p>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-text-dark truncate">
                        {i.nome}{i.grupo && <span className="font-normal text-primary"> · {i.grupo}</span>}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-0.5">
                        {aba === 'historico' && <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${SITUACAO_COR[p.situacao] ?? SITUACAO_COR.outro}`}>{p.situacaoNome || p.situacao}</span>}
                        <BadgeNota nota={p.nota} />
                      </div>
                      <Chips lista={i.destaques} />
                    </div>
                    <p className="text-sm font-bold text-primary shrink-0">{brl(p.total)}</p>
                  </button>
                </div>
              )
            })}
          </div>
        )
      )}

      {/* Orçamentos */}
      {!carregando && aba === 'orcamentos' && (
        <>
          <label className="flex items-center gap-2 text-sm text-gray-500 mb-3 cursor-pointer w-fit">
            <input type="checkbox" checked={verConvertidos} onChange={e => setVerConvertidos(e.target.checked)} className="accent-[#d2691e]" />
            Mostrar orçamentos já convertidos em pedido
          </label>
          {orcs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-3">
              <i className="fas fa-file-alt text-5xl"></i>
              <p>Nenhum orçamento.</p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 divide-y divide-gray-100">
              {orcs.map(o => {
                const c = clientes.find(x => x.id === o.cliente?.id)
                const nome = c ? nomeExibicao(c) : (o.cliente?.apelido || o.cliente?.nome)
                return (
                  <div key={o.id} className="flex items-center gap-3 px-4 py-3 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-text-dark truncate">
                        {nome}
                        {!o.cliente?.id && <span className="ml-2 text-[10px] font-semibold text-gray-400">sem cadastro</span>}
                        {o.convertidoEm && <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-green-100 text-green-800">virou pedido nº {o.convertidoNumero ?? ''}</span>}
                      </p>
                      <p className="text-xs text-gray-400">
                        {o.itens?.length ?? 0} ite{o.itens?.length === 1 ? 'm' : 'ns'} · atualizado em {o.atualizadoEm ? new Date(o.atualizadoEm).toLocaleDateString('pt-BR') : '—'}
                      </p>
                      {c && <Chips lista={destaquesDoCliente(c, grupos)} />}
                    </div>
                    <p className="text-sm font-bold text-primary">{brl(o.total)}</p>
                    <div className="flex gap-1.5">
                      {!o.convertidoEm ? (
                        <button onClick={() => abrirOrcamento(o)} title="Abrir / converter em pedido"
                                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 text-xs font-semibold cursor-pointer border-none">
                          <i className="fas fa-folder-open"></i><span className="hidden sm:inline">Abrir</span>
                        </button>
                      ) : (
                        <button onClick={() => abrirOrcamento(o, { comoBase: true })} title="Montar um pedido novo a partir deste orçamento"
                                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 text-xs font-semibold cursor-pointer border-none">
                          <i className="fas fa-copy"></i><span className="hidden sm:inline">Usar de novo</span>
                        </button>
                      )}
                      <button onClick={() => pdfOrcamento(o)} title="PDF"
                              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-orange-50 text-primary hover:bg-orange-100 text-xs font-semibold cursor-pointer border-none">
                        <i className="fas fa-file-pdf"></i>
                      </button>
                      <button onClick={() => excluirOrcamento(o)} title="Excluir"
                              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 text-xs font-semibold cursor-pointer border-none">
                        <i className="fas fa-trash"></i>
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {detalhe && (
        <ModalPedido pedido={detalhe} info={infoCliente(detalhe)} formas={formas} produtos={produtos}
                     onClose={() => setDetalheId(null)} onAtualizar={atualizarPedido} onEditar={editarPedido}
                     onConcluir={p => setConcluirId(p.id)}
                     onNota={(p, tipo) => setFluxoNota({ id: p.id, tipo })}
                     showToast={showToast} />
      )}

      {concluirId && pedidos.find(p => p.id === concluirId) && (
        <ModalConcluir pedido={pedidos.find(p => p.id === concluirId)} onClose={() => setConcluirId(null)}
                       onConcluido={(r, emitir) => {
                         atualizarPedido(r)
                         setConcluirId(null)
                         showToast('Pedido concluído no Bling.')
                         if (emitir !== 'nenhuma') setFluxoNota({ id: r.id, tipo: emitir })
                       }} />
      )}

      {fluxoNota && pedidos.find(p => p.id === fluxoNota.id) && (() => {
        const p = pedidos.find(x => x.id === fluxoNota.id)
        return (
          <FluxoNota pedido={{ ...p, clienteNome: infoCliente(p).nome, clienteCelular: infoCliente(p).celular }} tipo={fluxoNota.tipo}
                     onClose={() => setFluxoNota(null)}
                     onNota={nota => atualizarPedido({ id: p.id, nota })} />
        )
      })()}
    </>
  )
}
