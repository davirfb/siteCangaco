import { useState, useEffect, useRef } from 'react'
import { api } from '../../lib/api.js'
import Modal from '../../components/Modal.jsx'
import { useEvento } from '../../hooks/useEvento.js'
import { formatarDocumento, nomeExibicao, filtrarClientes, ordenarClientes } from '../../lib/clientes.js'
import { gerarPedidoPDF } from '../../utils/gerarPDF.js'
import { comFardos } from '../../lib/pedidos.js'
import { linkWhatsApp } from '../../lib/contato.js'
import { brl, dataBR } from '../../../shared/formato.js'
import { notaAutorizada, notaFalhou, ACAO_PEDIDO as ACAO } from '../../../shared/regras.js'
import { LINK_BLING, BadgeNota, rotuloNota, enviarDanfeWhatsApp } from './NotaFiscal.jsx'

// Janelas da página Pedidos: detalhe do pedido, concluir, e o filtro de clientes.

export const SITUACAO_COR = {
  aberto:    'bg-orange-100 text-orange-800',
  concluido: 'bg-green-100 text-green-800',
  cancelado: 'bg-red-100 text-red-700',
  outro:     'bg-gray-100 text-gray-700',
}

export const Chips = ({ lista }) => lista.length > 0 && (
  <div className="flex flex-wrap gap-1 mt-1">
    {lista.map(d => (
      <span key={d} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-yellow-100 text-yellow-800">
        <i className="fas fa-star text-[8px]"></i>{d}
      </span>
    ))}
  </div>
)

/* ── Concluir pedido (pergunta sobre a nota) ── */
export function ModalConcluir({ pedido, onClose, onConcluido }) {
  const [emitir, setEmitir] = useState('nenhuma')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const jaTemNota = pedido.nota?.id && !notaFalhou(pedido.nota)

  async function confirmar() {
    setSalvando(true)
    setErro('')
    try {
      const r = await api('/pedidos', { method: 'POST', body: { acao: ACAO.situacao, id: pedido.id, para: 'concluido' } })
      onConcluido(r, jaTemNota ? 'nenhuma' : emitir)
    } catch (err) { setErro(err.message); setSalvando(false) }
  }

  const opcao = (valor, titulo, texto) => (
    <label className={`flex items-start gap-3 border-2 rounded-xl p-3 cursor-pointer ${emitir === valor ? 'border-primary bg-orange-50' : 'border-gray-200'}`}>
      <input type="radio" checked={emitir === valor} onChange={() => setEmitir(valor)} className="mt-1 accent-[#d2691e]" />
      <span><span className="block font-semibold text-sm text-text-dark">{titulo}</span><span className="block text-xs text-gray-500">{texto}</span></span>
    </label>
  )

  return (
    <Modal titulo={`Concluir pedido nº ${pedido.numero ?? ''}`} onClose={onClose} largura="max-w-md">
      <div className="p-5 flex flex-col gap-3">
        <p className="text-sm text-gray-600">O pedido passa para <strong>Atendido</strong> no Bling.</p>
        {jaTemNota ? (
          <p className="text-sm text-blue-800 bg-blue-50 rounded-lg px-3 py-2">Este pedido já tem {rotuloNota(pedido.nota)} ({pedido.nota.situacaoTexto}).</p>
        ) : (
          <>
            <p className="text-sm font-semibold text-text-dark mt-1">Emitir nota fiscal?</p>
            {opcao('nenhuma', 'Não emitir agora', 'Dá para emitir depois, pelo detalhe do pedido.')}
            {opcao('nfe', 'Emitir NF-e', 'Nota fiscal eletrônica (empresas / CNPJ).')}
            {opcao('nfce', 'Emitir NFC-e', 'Nota de consumidor (venda ao consumidor final).')}
          </>
        )}
        {erro && <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm">{erro}</div>}
        <div className="flex justify-end gap-3 pt-2">
          <button onClick={onClose} className="px-5 py-2.5 border-2 border-gray-300 rounded-lg text-sm font-semibold text-text-dark hover:border-primary cursor-pointer">Cancelar</button>
          <button onClick={confirmar} disabled={salvando}
                  className="px-6 py-2.5 bg-green-600 text-white rounded-lg text-sm font-semibold hover:bg-green-700 cursor-pointer border-none disabled:opacity-60 flex items-center gap-2">
            <i className={`fas ${salvando ? 'fa-spinner fa-spin' : 'fa-check'}`}></i> Concluir
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* ── Detalhe do pedido ── */
export function ModalPedido({ pedido: inicial, info, formas, produtos = [], onClose, onAtualizar, onEditar, onConcluir, onNota, showToast }) {
  const [pedido, setPedido] = useState(inicial)
  const [carregando, setCarregando] = useState(true)
  const [acao, setAcao] = useState('')

  // Busca a ficha completa ao abrir
  const buscarFicha = useEvento(id => {
    api('/pedidos', { method: 'POST', body: { acao: ACAO.detalhes, ids: [id] } })
      .then(r => {
        const p = r.pedidos[0]
        if (p?.excluido) {
          showToast('Este pedido não existe mais no Bling (foi excluído lá). Ele foi removido da lista.', 'error')
          window.dispatchEvent(new Event('cangaco:pedidosMudaram'))
          return
        }
        if (p) { setPedido(p); onAtualizar(p) }
      })
      .catch(err => showToast(err.message, 'error'))
      .finally(() => setCarregando(false))
  })
  useEffect(() => { buscarFicha(inicial.id) }, [inicial.id, buscarFicha])

  useEffect(() => { setPedido(p => ({ ...p, ...inicial, itens: p.itens?.length ? p.itens : inicial.itens })) }, [inicial])

  async function mudar(para, pergunta) {
    if (!window.confirm(pergunta)) return
    setAcao(para)
    try {
      const r = await api('/pedidos', { method: 'POST', body: { acao: ACAO.situacao, id: pedido.id, para } })
      const novo = { ...pedido, ...r }
      setPedido(novo); onAtualizar(novo)
      showToast(para === 'cancelado' ? 'Pedido cancelado no Bling.' : 'Pedido reaberto no Bling.')
    } catch (err) { showToast(err.message, 'error') }
    finally { setAcao('') }
  }

  const nomeCli = info.nome
  const pdf = () => gerarPedidoPDF({
    cliente: nomeCli, cnpj: formatarDocumento(pedido.cliente?.numeroDocumento), itens: comFardos(pedido.itens, produtos),
    total: pedido.total, obs: pedido.obs, numero: pedido.numero, data: pedido.data, titulo: 'PEDIDO',
  })
  function whatsapp() {
    const linhas = (pedido.itens ?? []).map(it => `• ${it.nome} ×${it.quantidade} — ${brl(it.quantidade * it.precoUnitario)}`).join('\n')
    const msg = [`🛍️ *PEDIDO Nº ${pedido.numero ?? ''}*`, '', `👤 *Cliente:* ${nomeCli}`, '', '*Produtos:*', linhas, '', `💰 *Total: ${brl(pedido.total)}*`,
      pedido.nota && notaAutorizada(pedido.nota) && (pedido.nota.linkDanfe || pedido.nota.linkPDF) ? `\n🧾 *Nota fiscal:* ${pedido.nota.linkDanfe || pedido.nota.linkPDF}` : null,
    ].filter(Boolean).join('\n')
    const cel = (info.celular || '').replace(/\D/g, '').replace(/^55/, '')
    window.open(linkWhatsApp(cel ? '55' + cel : '', msg), '_blank', 'noopener')
  }

  const forma = formas.find(f => f.id === (pedido.parcelas?.[0]?.formaPagamentoId ?? pedido.formaPagamentoId))?.descricao
  const aberto = pedido.situacao === 'aberto'
  const podeNota = pedido.situacao !== 'cancelado' && (!pedido.nota?.id || notaFalhou(pedido.nota))
  const btn = 'flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm cursor-pointer transition-colors'

  return (
    <Modal titulo={`Pedido nº ${pedido.numero ?? ''}`} onClose={onClose}>
      <div className="p-5 flex flex-col gap-4">
        {info.destaques.length > 0 && (
          <div className="bg-yellow-50 border-2 border-yellow-200 rounded-xl p-3">
            <p className="text-xs font-bold text-yellow-800 uppercase tracking-wide mb-1.5"><i className="fas fa-star mr-1"></i>Destaques deste cliente</p>
            <ul className="flex flex-col gap-1">{info.destaques.map(d => <li key={d} className="text-sm font-semibold text-yellow-900">• {d}</li>)}</ul>
          </div>
        )}

        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <p className="font-bold text-text-dark">{nomeCli}{info.grupo && <span className="font-normal text-primary text-sm"> · {info.grupo}</span>}</p>
            {info.apelido && <p className="text-xs text-gray-500">{pedido.cliente?.nome}</p>}
            <p className="text-xs text-gray-400">{formatarDocumento(pedido.cliente?.numeroDocumento)}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${SITUACAO_COR[pedido.situacao] ?? SITUACAO_COR.outro}`}>{pedido.situacaoNome || pedido.situacao}</span>
            <BadgeNota nota={pedido.nota} />
          </div>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div><dt className="text-[11px] text-gray-400 uppercase">Data</dt><dd className="text-text-dark">{dataBR(pedido.data)}</dd></div>
          <div><dt className="text-[11px] text-gray-400 uppercase">Entrega</dt><dd className="text-text-dark">{dataBR(pedido.dataPrevista)}</dd></div>
          <div><dt className="text-[11px] text-gray-400 uppercase">Pagamento</dt><dd className="text-text-dark">{forma ?? '—'}</dd></div>
          <div><dt className="text-[11px] text-gray-400 uppercase">Vencimento</dt><dd className="text-text-dark">{dataBR(pedido.parcelas?.[0]?.dataVencimento)}</dd></div>
        </dl>

        <div className="border border-gray-100 rounded-xl overflow-hidden">
          {carregando && !pedido.itens?.length && <p className="p-4 text-sm text-primary"><i className="fas fa-spinner fa-spin mr-2"></i>Carregando itens do Bling…</p>}
          {(pedido.itens ?? []).map((it, i) => (
            <div key={i} className={`flex items-center gap-3 px-3 py-2 text-sm ${i % 2 ? 'bg-gray-50' : ''}`}>
              <span className="flex-1 min-w-0 truncate text-text-dark">{it.nome}</span>
              <span className="text-gray-500 shrink-0">{it.quantidade} × {brl(it.precoUnitario)}</span>
              <span className="font-semibold text-primary shrink-0 w-24 text-right">{brl(it.quantidade * it.precoUnitario)}</span>
            </div>
          ))}
          <div className="flex justify-between px-3 py-2.5 bg-orange-50 font-bold">
            <span className="text-text-dark">Total</span><span className="text-primary">{brl(pedido.total)}</span>
          </div>
        </div>

        {pedido.obs && <p className="text-sm text-gray-600 bg-gray-50 rounded-lg px-3 py-2"><strong>Obs:</strong> {pedido.obs}</p>}

        {pedido.nota?.id && (
          <div className="border border-blue-100 bg-blue-50/50 rounded-xl p-3 flex items-center gap-3 flex-wrap">
            <i className="fas fa-receipt text-blue-700"></i>
            <span className="flex-1 text-sm text-blue-900 font-semibold">{rotuloNota(pedido.nota)} · {pedido.nota.situacaoTexto}</span>
            {notaAutorizada(pedido.nota) && (pedido.nota.linkDanfe || pedido.nota.linkPDF) && (
              <>
                <a href={pedido.nota.linkDanfe || pedido.nota.linkPDF} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-blue-700 hover:underline">DANFE</a>
                <button onClick={() => enviarDanfeWhatsApp({ nota: pedido.nota, numeroPedido: pedido.numero, clienteNome: nomeCli, celular: info.celular })}
                        className="text-xs font-semibold text-green-700 hover:underline cursor-pointer bg-transparent border-none">
                  <i className="fab fa-whatsapp mr-1"></i>Enviar ao cliente
                </button>
              </>
            )}
            {!notaAutorizada(pedido.nota) && !notaFalhou(pedido.nota) && (
              <button onClick={() => onNota(pedido, pedido.nota.tipo)} className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer bg-transparent border-none">Revisar / enviar</button>
            )}
            <a href={LINK_BLING[pedido.nota.tipo](pedido.nota.id)} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-blue-700 hover:underline">Abrir no Bling</a>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {aberto && (
            <>
              <button onClick={() => onConcluir(pedido)} className={`${btn} bg-green-600 text-white hover:bg-green-700 border-none`}><i className="fas fa-check"></i> Concluir</button>
              <button onClick={() => onEditar(pedido)} className={`${btn} bg-blue-50 text-blue-700 hover:bg-blue-100 border-none`}><i className="fas fa-edit"></i> Editar</button>
            </>
          )}
          {podeNota && (
            <>
              <button onClick={() => onNota(pedido, 'nfe')} className={`${btn} bg-white border-2 border-blue-200 text-blue-700 hover:border-blue-500`}><i className="fas fa-receipt"></i> Emitir NF-e</button>
              <button onClick={() => onNota(pedido, 'nfce')} className={`${btn} bg-white border-2 border-blue-200 text-blue-700 hover:border-blue-500`}><i className="fas fa-receipt"></i> Emitir NFC-e</button>
            </>
          )}
          <button onClick={pdf} disabled={!pedido.itens?.length} className={`${btn} bg-white border-2 border-primary text-primary hover:bg-primary hover:text-white disabled:opacity-50`}><i className="fas fa-file-pdf"></i> PDF</button>
          <button onClick={whatsapp} disabled={!pedido.itens?.length} className={`${btn} bg-white border-2 border-green-600 text-green-700 hover:bg-green-600 hover:text-white disabled:opacity-50`}><i className="fab fa-whatsapp"></i> WhatsApp</button>
          <a href={LINK_BLING.pedido(pedido.id)} target="_blank" rel="noopener noreferrer" className={`${btn} bg-white border-2 border-gray-200 text-text-dark hover:border-primary`}><i className="fas fa-external-link-alt"></i> Bling</a>
          {aberto && (
            <button onClick={() => mudar('cancelado', `Cancelar o pedido nº ${pedido.numero}?\n\nEle fica como "Cancelado" no Bling.${pedido.nota && notaAutorizada(pedido.nota) ? '\n\nATENÇÃO: a nota fiscal autorizada precisa ser cancelada no painel do Bling.' : ''}`)}
                    disabled={!!acao} className={`${btn} bg-red-50 text-red-600 hover:bg-red-100 border-none ml-auto`}>
              <i className="fas fa-ban"></i> Cancelar pedido
            </button>
          )}
          {pedido.situacao === 'concluido' && (
            <button onClick={() => mudar('aberto', `Reabrir o pedido nº ${pedido.numero}? Ele volta para "Em aberto" no Bling.`)}
                    disabled={!!acao} className={`${btn} bg-gray-100 text-gray-600 hover:bg-gray-200 border-none ml-auto`}>
              <i className="fas fa-undo"></i> Reabrir
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

/* ── Filtro de clientes (vários) ── */
export function FiltroClientes({ clientes, grupos, valor, onChange }) {
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const ref = useRef(null)
  useEffect(() => {
    const fora = e => { if (ref.current && !ref.current.contains(e.target)) setAberto(false) }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [])
  const sel = new Set(valor)
  const lista = ordenarClientes(filtrarClientes(clientes.filter(c => c.situacao !== 'E'), busca, grupos)).slice(0, 60)
  const gruposFiltrados = grupos.filter(g => !busca.trim() || g.nome.toLowerCase().includes(busca.toLowerCase()))

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAberto(a => !a)}
              className={`flex items-center gap-2 px-3 py-2.5 border-2 rounded-lg text-sm bg-white cursor-pointer whitespace-nowrap ${valor.length ? 'border-primary text-primary font-semibold' : 'border-gray-200 text-text-dark'}`}>
        <i className="fas fa-user-check"></i>
        {valor.length ? `${valor.length} cliente${valor.length > 1 ? 's' : ''}` : 'Filtrar clientes'}
      </button>
      {aberto && (
        <div className="absolute z-30 right-0 mt-1 w-80 max-w-[90vw] bg-white border border-gray-200 rounded-xl shadow-lg">
          <div className="p-2 border-b border-gray-100 flex gap-2">
            <input autoFocus value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar cliente ou grupo"
                   className="flex-1 px-3 py-2 border-2 border-gray-200 rounded-lg text-sm focus:outline-none focus:border-primary" />
            {valor.length > 0 && <button onClick={() => onChange([])} className="text-xs text-red-500 font-semibold cursor-pointer bg-transparent border-none">Limpar</button>}
          </div>
          <div className="max-h-72 overflow-y-auto">
            {gruposFiltrados.map(g => {
              const ids = clientes.filter(c => c.grupoId === g.id).map(c => c.id)
              const todos = ids.length > 0 && ids.every(id => sel.has(id))
              return (
                <label key={g.id} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-orange-50 bg-orange-50/40">
                  <input type="checkbox" checked={todos} className="accent-[#d2691e]"
                         onChange={() => onChange(todos ? valor.filter(id => !ids.includes(id)) : [...new Set([...valor, ...ids])])} />
                  <span className="text-sm font-semibold text-primary"><i className="fas fa-object-group mr-1"></i>{g.nome} ({ids.length})</span>
                </label>
              )
            })}
            {lista.map(c => (
              <label key={c.id} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-gray-50">
                <input type="checkbox" checked={sel.has(c.id)} className="accent-[#d2691e]"
                       onChange={() => onChange(sel.has(c.id) ? valor.filter(x => x !== c.id) : [...valor, c.id])} />
                <span className="text-sm text-text-dark truncate">{nomeExibicao(c)}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

