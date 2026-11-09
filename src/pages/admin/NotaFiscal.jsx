import { useState, useEffect, useRef } from 'react'
import { useEvento } from '../../hooks/useEvento.js'
import { api } from '../../lib/api.js'
import Modal from '../../components/Modal.jsx'
import { linkWhatsApp } from '../../lib/contato.js'
import { confirmarRepeticao } from '../../lib/confirmar.js'
import { brl, esperar } from '../../../shared/formato.js'
import { notaAutorizada, notaAguardando, notaFalhou, notaBloqueada, ACAO_PEDIDO as ACAO } from '../../../shared/regras.js'

// Nota fiscal do pedido: selo de situação e o fluxo gerar (rascunho) → revisar → enviar à SEFAZ.

export const LINK_BLING = {
  pedido: id => `https://www.bling.com.br/vendas.php#edit/${id}`,
  nfe:    id => `https://www.bling.com.br/notas.fiscais.php#edit/${id}`,
  nfce:   id => `https://www.bling.com.br/nfces.php#edit/${id}`,
}
// Abre o WhatsApp do cliente com o link do DANFE (sem celular, o WhatsApp pede o contato)
export function enviarDanfeWhatsApp({ nota, numeroPedido, clienteNome, celular }) {
  const link = nota.linkDanfe || nota.linkPDF
  const msg = [
    `Olá, ${clienteNome}!`,
    '',
    `Segue a ${nota.tipo === 'nfce' ? 'NFC-e' : 'nota fiscal (NF-e)'} nº ${nota.numero} referente ao pedido nº ${numeroPedido ?? ''}:`,
    link,
    '',
    'Cangaço Alimentos',
  ].join('\n')
  const cel = String(celular || '').replace(/\D/g, '').replace(/^55/, '')
  window.open(linkWhatsApp(cel ? '55' + cel : '', msg), '_blank', 'noopener')
}

export const rotuloNota = n => `${n.tipo === 'nfce' ? 'NFC-e' : 'NF-e'}${n.numero ? ' ' + n.numero : ''}`

export function BadgeNota({ nota }) {
  if (!nota?.id) return null
  const cor = notaAutorizada(nota) ? 'bg-blue-100 text-blue-800' : notaFalhou(nota) ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-800'
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${cor}`}>
      <i className="fas fa-receipt text-[9px]"></i>{rotuloNota(nota)} · {nota.situacaoTexto || 'Pendente'}
    </span>
  )
}

// Etapas da janela de nota: gerando → revisar → enviando → pronta | aguardando | rejeitada (ou erro ao gerar)
export const ETAPA = {
  gerando: 'gerando', revisar: 'revisar', enviando: 'enviando',
  pronta: 'pronta', aguardando: 'aguardando', rejeitada: 'rejeitada', erro: 'erro',
}

// Em que etapa a janela abre para uma nota que já existe.
// semDecisao: etapa quando a nota não está autorizada, aguardando nem rejeitada (rascunho)
export function etapaDaNota(nota, semDecisao = ETAPA.revisar) {
  if (notaAutorizada(nota)) return ETAPA.pronta
  if (notaAguardando(nota)) return ETAPA.aguardando
  if (notaFalhou(nota) || notaBloqueada(nota)) return ETAPA.rejeitada
  return semDecisao
}

// Gerações de nota em andamento, por pedido. Fica fora do componente: fechar e reabrir
// a janela (ou o StrictMode rodar o efeito duas vezes) reaproveita a mesma chamada
// em vez de pedir outra nota ao Bling.
const geracoesEmAndamento = new Map()

function gerarNotaUmaVez(pedidoId, tipo, forcar = false) {
  const chave = `${pedidoId}:${tipo}`
  let promessa = geracoesEmAndamento.get(chave)
  if (!promessa) {
    promessa = api('/pedidos', { method: 'POST', body: { acao: ACAO.notaGerar, id: pedidoId, tipo, ...(forcar && { forcar: true }) } })
      .finally(() => geracoesEmAndamento.delete(chave))
    geracoesEmAndamento.set(chave, promessa)
  }
  return promessa
}

// Depois de enviar à SEFAZ: consulta a cada 3 s, até 6 vezes, enquanto a nota estiver "aguardando"
const CONSULTAS_SEFAZ = 6
const INTERVALO_CONSULTA_MS = 3000

/* ── Emissão de nota: gerar (rascunho) → revisar → enviar à SEFAZ ── */
export function FluxoNota({ pedido, tipo, onClose, onNota }) {
  const notaExistente = pedido.nota?.id && !notaFalhou(pedido.nota) ? pedido.nota : null
  const [etapa, setEtapa] = useState(notaExistente ? etapaDaNota(notaExistente) : ETAPA.gerando)
  const [nota, setNota]   = useState(notaExistente)
  const [natureza, setNatureza] = useState(null)
  const [erro, setErro]   = useState('')
  const [incerto, setIncerto] = useState(false)
  const tipoNota = nota?.tipo ?? tipo
  const nomeTipo = tipoNota === 'nfce' ? 'NFC-e' : 'NF-e'

  function atualizar(n) { setNota(n); onNota(n) }

  function gerar(forcar = false) {
    setErro('')
    setEtapa(ETAPA.gerando)
    gerarNotaUmaVez(pedido.id, tipo, forcar)
      .then(r => { atualizar(r.nota); setNatureza(r.naturezaNome); setEtapa(ETAPA.revisar) })
      .catch(err => { setErro(err.message); setIncerto(!!err.incerto); setEtapa(ETAPA.erro) })
  }

  // Abre direto gerando a nota (só se o pedido ainda não tem uma válida)
  const abriuGerando = useRef(etapa === ETAPA.gerando)
  const gerarAoAbrir = useEvento(() => { if (abriuGerando.current) gerar() })
  useEffect(() => { gerarAoAbrir() }, [gerarAoAbrir])

  async function enviar() {
    setErro('')
    setEtapa(ETAPA.enviando)
    try {
      let r = await api('/pedidos', { method: 'POST', body: { acao: ACAO.notaEnviar, id: pedido.id } })
      atualizar(r.nota)
      // SEFAZ pode demorar alguns segundos: consulta de novo enquanto estiver aguardando
      for (let i = 0; i < CONSULTAS_SEFAZ && notaAguardando(r.nota); i++) {
        await esperar(INTERVALO_CONSULTA_MS)
        r = await api('/pedidos', { method: 'POST', body: { acao: ACAO.notaConsultar, id: pedido.id } })
        atualizar(r.nota)
      }
      setEtapa(etapaDaNota(r.nota, ETAPA.rejeitada))
    } catch (err) {
      setErro(err.message)
      try { atualizar((await api('/pedidos', { method: 'POST', body: { acao: ACAO.notaConsultar, id: pedido.id } })).nota) } catch (e) { console.warn('consultar nota após falha no envio', e) }
      setEtapa(ETAPA.rejeitada)
    }
  }

  async function consultar() {
    try {
      const r = await api('/pedidos', { method: 'POST', body: { acao: ACAO.notaConsultar, id: pedido.id } })
      atualizar(r.nota)
      setEtapa(etapaDaNota(r.nota))
    } catch (err) { setErro(err.message) }
  }

  const linkBling = nota?.id ? LINK_BLING[tipoNota](nota.id) : null
  const btn = 'flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm cursor-pointer transition-colors'

  return (
    <Modal titulo={`${nomeTipo} do pedido nº ${pedido.numero ?? ''}`} onClose={onClose} largura="max-w-lg">
      <div className="p-5 flex flex-col gap-4">
        {(etapa === ETAPA.gerando || etapa === ETAPA.enviando) && (
          <div className="flex flex-col items-center gap-3 py-10 text-primary text-center">
            <i className="fas fa-spinner fa-spin text-4xl"></i>
            <p className="font-semibold">{etapa === ETAPA.gerando ? `Gerando ${nomeTipo} no Bling…` : 'Enviando à SEFAZ… pode levar alguns segundos'}</p>
          </div>
        )}

        {etapa === ETAPA.erro && (
          <>
            <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm">{erro}</div>
            {incerto && (
              <div className="flex flex-col sm:flex-row gap-2">
                <a href={LINK_BLING.pedido(pedido.id)} target="_blank" rel="noopener noreferrer" className={`${btn} flex-1 bg-white border-2 border-gray-200 text-text-dark hover:border-primary`}>
                  <i className="fas fa-external-link-alt"></i> Conferir no Bling
                </a>
                <button onClick={() => { if (confirmarRepeticao(`Gerar outra ${nomeTipo} para o pedido nº ${pedido.numero ?? ''}?`, `a ${nomeTipo} deste pedido`, 'GERAR')) gerar(true) }}
                        className={`${btn} flex-1 bg-primary text-white border-none`}>
                  <i className="fas fa-redo"></i> Gerar mesmo assim
                </button>
              </div>
            )}
          </>
        )}

        {etapa === ETAPA.revisar && nota && (
          <>
            <div className="bg-yellow-50 border-2 border-yellow-200 rounded-xl p-4 text-sm text-yellow-900">
              <p className="font-bold mb-1"><i className="fas fa-exclamation-triangle mr-1"></i>Confira antes de enviar</p>
              A {nomeTipo} foi criada no Bling como <strong>rascunho</strong>. Ao enviar, ela vai para a SEFAZ e passa a valer como nota fiscal.
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-gray-400">Número / série</dt><dd className="text-text-dark">{nota.numero ?? '—'} / {nota.serie ?? '—'}</dd>
              <dt className="text-gray-400">Cliente</dt>        <dd className="text-text-dark">{pedido.clienteNome}</dd>
              <dt className="text-gray-400">Valor</dt>          <dd className="text-text-dark font-bold">{brl(nota.valor ?? pedido.total)}</dd>
              <dt className="text-gray-400">Natureza</dt>       <dd className="text-text-dark">{natureza ?? 'a padrão do Bling'}</dd>
              <dt className="text-gray-400">Situação</dt>       <dd className="text-text-dark">{nota.situacaoTexto || 'Pendente'}</dd>
            </dl>
            <p className="text-xs text-gray-500">Para mudar natureza de operação, impostos ou outros dados, abra no Bling, ajuste e volte aqui para enviar.</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button onClick={enviar} className={`${btn} flex-1 bg-primary text-white hover:bg-dark-brown border-none`}>
                <i className="fas fa-paper-plane"></i> Enviar à SEFAZ
              </button>
              <a href={linkBling} target="_blank" rel="noopener noreferrer" className={`${btn} bg-white border-2 border-gray-200 text-text-dark hover:border-primary`}>
                <i className="fas fa-external-link-alt"></i> Abrir no Bling
              </a>
            </div>
            <button onClick={onClose} className="text-sm text-gray-500 hover:text-primary cursor-pointer bg-transparent border-none">Deixar para depois</button>
          </>
        )}

        {etapa === ETAPA.aguardando && (
          <>
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg px-4 py-3 text-sm text-yellow-900">
              A SEFAZ ainda está processando ({nota?.situacaoTexto}). Consulte de novo em instantes.
            </div>
            <button onClick={consultar} className={`${btn} bg-primary text-white border-none`}><i className="fas fa-sync-alt"></i> Consultar situação</button>
          </>
        )}

        {etapa === ETAPA.rejeitada && (
          <>
            <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm">
              <p className="font-bold mb-1">{nomeTipo} não autorizada{nota?.situacaoTexto ? ` (${nota.situacaoTexto})` : ''}</p>
              {erro || 'Veja o motivo no Bling, corrija e tente enviar de novo.'}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              {nota?.id && !notaFalhou(nota) && (
                <button onClick={enviar} className={`${btn} flex-1 bg-primary text-white border-none`}><i className="fas fa-redo"></i> Tentar enviar de novo</button>
              )}
              {linkBling && (
                <a href={linkBling} target="_blank" rel="noopener noreferrer" className={`${btn} bg-white border-2 border-gray-200 text-text-dark hover:border-primary`}>
                  <i className="fas fa-external-link-alt"></i> Abrir no Bling
                </a>
              )}
              <button onClick={consultar} className={`${btn} bg-white border-2 border-gray-200 text-text-dark hover:border-primary`}><i className="fas fa-sync-alt"></i> Consultar</button>
            </div>
          </>
        )}

        {etapa === ETAPA.pronta && nota && (
          <>
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
                <i className="fas fa-check text-3xl text-green-600"></i>
              </div>
              <p className="font-bold text-text-dark">{nomeTipo} nº {nota.numero} autorizada!</p>
              {nota.chaveAcesso && <p className="text-[11px] text-gray-400 break-all">{nota.chaveAcesso}</p>}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              {(nota.linkDanfe || nota.linkPDF) && (
                <a href={nota.linkDanfe || nota.linkPDF} target="_blank" rel="noopener noreferrer" className={`${btn} flex-1 bg-primary text-white hover:bg-dark-brown`}>
                  <i className="fas fa-file-pdf"></i> Abrir DANFE
                </a>
              )}
              {nota.xml && (
                <a href={nota.xml} target="_blank" rel="noopener noreferrer" className={`${btn} bg-white border-2 border-gray-200 text-text-dark hover:border-primary`}>
                  <i className="fas fa-code"></i> XML
                </a>
              )}
            </div>
            {(nota.linkDanfe || nota.linkPDF) && (
              <button onClick={() => enviarDanfeWhatsApp({ nota, numeroPedido: pedido.numero, clienteNome: pedido.clienteNome, celular: pedido.clienteCelular })}
                      className={`${btn} bg-green-600 text-white hover:bg-green-700 border-none`}>
                <i className="fab fa-whatsapp text-lg"></i>
                Enviar DANFE ao cliente{pedido.clienteCelular ? ` (${pedido.clienteCelular})` : ''}
              </button>
            )}
            {!pedido.clienteCelular && <p className="text-xs text-gray-400 text-center -mt-2">Cliente sem celular cadastrado: o WhatsApp vai pedir o contato.</p>}
          </>
        )}
      </div>
    </Modal>
  )
}

