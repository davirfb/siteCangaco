import { useState, useEffect } from 'react'
import { api } from '../../lib/api.js'
import { obterClientes } from '../../lib/dados.js'
import { useRascunho, limparRascunhos, mudou } from '../../hooks/useRascunho.js'
import {
  formatarDocumento, nomeExibicao, filtrarClientes, ordenarClientes,
  soDigitos, destaquesDoCliente,
} from '../../lib/clientes.js'
import { gerarListaClientesPDF } from '../../utils/gerarPDF.js'
import { dataHoraBR } from '../../../shared/formato.js'
import Modal from '../../components/Modal.jsx'
import { ModalCliente, InputDestaques, ChipsDestaques } from './FormCliente.jsx'
import { useEvento } from '../../hooks/useEvento.js'
import { inputCls, labelCls } from '../../components/estilos.js'

const SINCRONIZAR_APOS_MS = 30 * 60 * 1000


const ativo = c => c.situacao !== 'I' && c.situacao !== 'E'


// Ficha completa → item da lista
function paraLista(c) {
  return {
    id: String(c.id), nome: c.nome, apelido: c.apelido ?? '', fantasia: c.fantasia ?? '',
    grupoId: c.grupoId ?? null, destaques: c.destaques ?? [], tabelaPreco: c.tabelaPreco ?? null,
    codigo: c.codigo ?? '', situacao: c.situacao ?? 'A', tipo: c.tipo,
    numeroDocumento: soDigitos(c.numeroDocumento), telefone: c.telefone ?? '', celular: c.celular ?? '',
    email: c.email ?? '', municipio: c.endereco?.geral?.municipio ?? '', uf: c.endereco?.geral?.uf ?? '',
  }
}

/* ── Modal do grupo (rede de filiais) ── */
function ModalGrupo({ grupo, clientes, grupos, onClose, onSaved, onExcluido, showToast }) {
  const chave = `rascunho:grupo:${grupo?.id ?? 'novo'}`
  const [original] = useState(() => ({
    nome:       grupo?.nome ?? '',
    destaques:  grupo?.destaques ?? [],
    clienteIds: clientes.filter(c => grupo && c.grupoId === grupo.id).map(c => c.id),
  }))
  const [form, setForm] = useRascunho(chave, original)
  const [busca, setBusca]   = useState('')
  const [erro, setErro]     = useState('')
  const [saving, setSaving] = useState(false)

  const selecionados = new Set(form.clienteIds)
  const alternar = id => setForm(f => ({
    ...f, clienteIds: selecionados.has(id) ? f.clienteIds.filter(x => x !== id) : [...f.clienteIds, id],
  }))
  // Selecionados primeiro, depois os demais clientes ativos
  const candidatos = ordenarClientes(filtrarClientes(clientes.filter(c => ativo(c) || selecionados.has(c.id)), busca, grupos))
    .sort((a, b) => Number(selecionados.has(b.id)) - Number(selecionados.has(a.id)))
  const nomeGrupo = id => grupos.find(g => g.id === id)?.nome

  async function salvar(e) {
    e.preventDefault()
    setErro('')
    setSaving(true)
    try {
      const salvo = await api('/clientes', { method: 'POST', body: { acao: 'grupo_salvar', grupo: { ...form, id: grupo?.id } } })
      onSaved(salvo, !grupo)
      onClose()
    } catch (err) { setErro(err.message) }
    finally { setSaving(false) }
  }

  async function excluir() {
    if (!window.confirm(`Excluir o grupo "${grupo.nome}"?\n\nAs filiais continuam cadastradas, só deixam de estar agrupadas.`)) return
    try {
      await api('/clientes', { method: 'POST', body: { acao: 'grupo_excluir', id: grupo.id } })
      onExcluido(grupo.id)
      onClose()
    } catch (err) { showToast(err.message, 'error') }
  }

  return (
    <Modal titulo={grupo ? 'Editar Grupo' : 'Novo Grupo'} onClose={onClose}
           confirmarAoFechar={() => (mudou(form, original) ? 'Fechar sem salvar? As mudanças no grupo serão perdidas.' : null)}>
        <form onSubmit={salvar} className="p-5 flex flex-col gap-4">
          <div>
            <label className={labelCls}>Nome do grupo *</label>
            <input value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} required
                   placeholder="Ex: Supermercado Mais Econômico" className={inputCls} />
          </div>

          <div>
            <label className={labelCls}>Destaques do grupo <span className="text-[11px] font-normal text-gray-400">valem para todas as filiais</span></label>
            <InputDestaques valor={form.destaques} onChange={v => setForm(f => ({ ...f, destaques: v }))}
                            placeholder="Ex: Pagamento só com boleto 28 dias" />
          </div>

          <div>
            <label className={labelCls}>Filiais <span className="text-[11px] font-normal text-gray-400">{form.clienteIds.length} selecionada{form.clienteIds.length !== 1 ? 's' : ''}</span></label>
            <div className="relative mb-2">
              <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar cliente para adicionar"
                     className={inputCls + ' pl-9'} />
            </div>
            <div className="border-2 border-gray-100 rounded-lg max-h-72 overflow-y-auto divide-y divide-gray-100">
              {candidatos.length === 0 && <p className="text-sm text-gray-400 p-4 text-center">Nenhum cliente encontrado.</p>}
              {candidatos.map(c => {
                const outro = c.grupoId && c.grupoId !== grupo?.id ? nomeGrupo(c.grupoId) : null
                return (
                  <label key={c.id} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-gray-50">
                    <input type="checkbox" checked={selecionados.has(c.id)} onChange={() => alternar(c.id)}
                           className="w-4 h-4 accent-[#d2691e]" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-text-dark truncate">{nomeExibicao(c)}</span>
                      <span className="block text-xs text-gray-400 truncate">
                        {[formatarDocumento(c.numeroDocumento), c.municipio].filter(Boolean).join(' · ')}
                        {outro && <span className="text-orange-600"> · hoje no grupo {outro}</span>}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          </div>

          {erro && <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm" role="alert">{erro}</div>}

          <div className="flex justify-between gap-3 pt-2 flex-wrap">
            {grupo ? (
              <button type="button" onClick={excluir}
                      className="px-4 py-2.5 rounded-lg text-sm font-semibold bg-red-50 text-red-500 hover:bg-red-100 cursor-pointer border-none">
                <i className="fas fa-trash mr-1.5"></i>Excluir grupo
              </button>
            ) : <span />}
            <div className="flex gap-3">
              <button type="button" onClick={onClose}
                      className="px-5 py-2.5 border-2 border-gray-300 rounded-lg text-sm font-semibold text-text-dark hover:border-primary hover:text-primary transition-colors cursor-pointer">
                Cancelar
              </button>
              <button type="submit" disabled={saving}
                      className="px-6 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-dark-brown transition-colors disabled:opacity-60 cursor-pointer flex items-center gap-2">
                <i className={`fas ${saving ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
                {saving ? 'Salvando…' : 'Salvar grupo'}
              </button>
            </div>
          </div>
        </form>
    </Modal>
  )
}

/* ── Linha de cliente na lista ── */
function LinhaCliente({ c, grupos, emGrupo, onEditar, onSituacao }) {
  const inativo = !ativo(c)
  const fone = c.celular || c.telefone
  return (
    <div className={`flex items-center gap-3 p-3 sm:p-4 ${emGrupo ? 'sm:pl-8' : ''} ${inativo ? 'opacity-60' : ''}`}>
      <div className="w-10 h-10 rounded-full bg-orange-50 text-primary flex items-center justify-center shrink-0 font-bold">
        {nomeExibicao(c).charAt(0).toUpperCase() || '?'}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-text-dark text-sm truncate">
          {nomeExibicao(c)}
          {inativo && <span className="ml-2 inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700 align-middle">Inativo</span>}
        </p>
        {c.apelido && <p className="text-xs text-gray-500 truncate">{c.nome}</p>}
        <p className="text-xs text-gray-400 truncate">
          {[formatarDocumento(c.numeroDocumento), fone, c.municipio && `${c.municipio}${c.uf ? '/' + c.uf : ''}`].filter(Boolean).join(' · ') || 'Sem documento'}
        </p>
        <ChipsDestaques lista={emGrupo ? (c.destaques ?? []) : destaquesDoCliente(c, grupos)} />
      </div>
      <button onClick={() => onEditar(c.id)} title="Editar"
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 text-xs font-semibold transition-colors cursor-pointer border-none">
        <i className="fas fa-edit"></i><span className="hidden sm:inline">Editar</span>
      </button>
      <button onClick={() => onSituacao(c)} title={inativo ? 'Reativar' : 'Inativar'}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer border-none ${inativo ? 'bg-green-50 text-green-700 hover:bg-green-100' : 'bg-red-50 text-red-500 hover:bg-red-100'}`}>
        <i className={`fas ${inativo ? 'fa-undo' : 'fa-user-slash'}`}></i>
        <span className="hidden sm:inline">{inativo ? 'Reativar' : 'Inativar'}</span>
      </button>
    </div>
  )
}

/* ── Seção Clientes ── */
export default function SecaoClientes({ showToast }) {
  const [clientes,     setClientes]     = useState([])
  const [grupos,       setGrupos]       = useState([])
  const [ultimaSync,   setUltimaSync]   = useState(null)
  const [carregando,   setCarregando]   = useState(true)
  const [sincronizando, setSincronizando] = useState(false)
  const [erro,         setErro]         = useState('')
  const [busca,  setBusca]  = useRascunho('admin:clientes:busca', '')
  const [filtro, setFiltro] = useRascunho('admin:clientes:filtro', 'ativos')
  const [modal,  setModal]  = useRascunho('admin:modalCliente', null)
  const [modalGrupo, setModalGrupo] = useRascunho('admin:modalGrupo', null)

  async function carregarLista() {
    const r = await obterClientes()
    setClientes(r.clientes)
    setGrupos(r.grupos ?? [])
    setUltimaSync(r.ultimaSincronizacao)
    return r
  }

  async function sincronizar({ completo = false, silencioso = false } = {}) {
    setSincronizando(true)
    try {
      const r = await api('/clientes', { method: 'POST', body: { acao: 'sincronizar', completo } })
      await carregarLista()
      if (!silencioso) showToast(r.total ? `${r.total} cliente(s) atualizado(s) do Bling.` : 'Clientes já estão em dia.')
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setSincronizando(false)
    }
  }

  // Ao abrir: mostra a lista guardada e atualiza com o Bling se precisar
  const carregarAoAbrir = useEvento(async () => {
    try {
      const r = await carregarLista()
      setCarregando(false)
      // Primeira vez: importa tudo do Bling. Depois: só o que mudou, se faz mais de 30 min
      if (!r.ultimaSincronizacao) await sincronizar({ completo: true })
      else if (Date.now() - r.ultimaSincronizacao > SINCRONIZAR_APOS_MS) await sincronizar({ silencioso: true })
    } catch (err) {
      setErro(err.message)
      setCarregando(false)
    }
  })
  useEffect(() => { carregarAoAbrir() }, [carregarAoAbrir])

  async function alternarSituacao(c) {
    const ativar = !ativo(c)
    if (!ativar && !window.confirm(`Inativar "${nomeExibicao(c)}"?\n\nO cliente fica inativo no Bling e some das listas. O histórico de pedidos e notas é mantido.`)) return
    try {
      const r = await api('/clientes', { method: 'POST', body: { acao: 'situacao', id: c.id, ativo: ativar } })
      setClientes(prev => prev.map(x => x.id === c.id ? { ...x, situacao: r.situacao } : x))
      showToast(ativar ? 'Cliente reativado.' : 'Cliente inativado.')
    } catch (err) { showToast(err.message, 'error') }
  }

  function handleSaved(c, novo) {
    const item = paraLista(c)
    setClientes(prev => novo ? [...prev, item] : prev.map(x => x.id === item.id ? { ...x, ...item } : x))
    showToast(novo ? 'Cliente cadastrado no Bling!' : 'Cliente atualizado no Bling!')
  }

  function handleGrupoSalvo(g, novo) {
    const membros = new Set(g.clienteIds)
    setGrupos(prev => novo ? [...prev, { id: g.id, nome: g.nome, destaques: g.destaques }]
                           : prev.map(x => x.id === g.id ? { ...x, nome: g.nome, destaques: g.destaques } : x))
    setClientes(prev => prev.map(c => membros.has(c.id) ? { ...c, grupoId: g.id }
                                      : c.grupoId === g.id ? { ...c, grupoId: null } : c))
    showToast(novo ? 'Grupo criado!' : 'Grupo atualizado!')
  }

  function handleGrupoExcluido(id) {
    setGrupos(prev => prev.filter(g => g.id !== id))
    setClientes(prev => prev.map(c => c.grupoId === id ? { ...c, grupoId: null } : c))
    showToast('Grupo excluído.')
  }

  function fecharModal() {
    limparRascunhos('rascunho:cliente:')
    setModal(null)
  }

  function fecharModalGrupo() {
    limparRascunhos('rascunho:grupo:')
    setModalGrupo(null)
  }

  const validos = clientes.filter(c => c.situacao !== 'E')
  const porFiltro = validos.filter(c => filtro === 'todos' || (filtro === 'ativos' ? ativo(c) : !ativo(c)))
  const visiveis = ordenarClientes(filtrarClientes(porFiltro, busca, grupos))
  const qtdAtivos = validos.filter(ativo).length

  // Agrupa a lista: grupos (por nome) com suas filiais, depois clientes sem grupo
  const idsGrupos = new Set(grupos.map(g => g.id))
  const secoes = ordenarClientes(grupos.map(g => ({ ...g, apelido: g.nome })))
    .map(g => ({ grupo: g, clientes: visiveis.filter(c => c.grupoId === g.id) }))
    .filter(s => s.clientes.length > 0)
  const semGrupo = visiveis.filter(c => !c.grupoId || !idsGrupos.has(c.grupoId))

  function imprimir() {
    const linha = c => ({
      nome:      nomeExibicao(c),
      razao:     c.apelido ? c.nome : (c.fantasia && c.fantasia !== c.nome ? c.fantasia : ''),
      documento: formatarDocumento(c.numeroDocumento),
      telefone:  [c.celular, c.telefone].filter(Boolean).join(' / '),
      cidade:    c.municipio ? `${c.municipio}${c.uf ? '/' + c.uf : ''}` : '',
      destaques: c.destaques ?? [],
    })
    const rotulo = { ativos: 'Ativos', inativos: 'Inativos', todos: 'Todos' }[filtro]
    gerarListaClientesPDF({
      subtitulo: busca ? `${rotulo} · busca "${busca}"` : rotulo,
      secoes: [
        ...secoes.map(s => ({ titulo: s.grupo.nome, destaques: s.grupo.destaques, clientes: s.clientes.map(linha) })),
        ...(semGrupo.length ? [{ titulo: secoes.length ? 'Sem grupo' : '', clientes: semGrupo.map(linha) }] : []),
      ],
    })
  }

  const tabCls = sel => `px-3 py-1.5 rounded-lg text-sm font-semibold cursor-pointer border-none transition-colors ${sel ? 'bg-primary text-white' : 'bg-white text-text-dark hover:bg-gray-100'}`
  const btnSec = 'flex items-center gap-2 bg-white border-2 border-primary text-primary px-3 py-2 rounded-lg font-semibold text-sm hover:bg-primary hover:text-white transition-colors cursor-pointer disabled:opacity-50'

  return (
    <>
      <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-bold text-text-dark">Clientes</h2>
          <p className="text-sm text-gray-400 mt-0.5">
            {qtdAtivos} ativo{qtdAtivos !== 1 ? 's' : ''} · {grupos.length} grupo{grupos.length !== 1 ? 's' : ''} · sincronizado com o Bling em {dataHoraBR(ultimaSync)}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => sincronizar()} disabled={sincronizando} className={btnSec} title="Sincronizar com o Bling">
            <i className={`fas fa-sync-alt ${sincronizando ? 'fa-spin' : ''}`}></i>
            <span className="hidden sm:inline">{sincronizando ? 'Sincronizando…' : 'Sincronizar'}</span>
          </button>
          <button onClick={imprimir} disabled={visiveis.length === 0} className={btnSec} title="Imprimir lista">
            <i className="fas fa-print"></i>
            <span className="hidden sm:inline">Imprimir</span>
          </button>
          <button onClick={() => setModalGrupo('novo')} className={btnSec} title="Novo grupo">
            <i className="fas fa-object-group"></i>
            <span className="hidden sm:inline">Novo Grupo</span>
          </button>
          <button onClick={() => setModal('novo')}
                  className="flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-lg font-semibold text-sm hover:bg-dark-brown transition-colors cursor-pointer border-none">
            <i className="fas fa-plus"></i>
            <span className="hidden sm:inline">Novo Cliente</span>
            <span className="sm:hidden">Novo</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
          <input value={busca} onChange={e => setBusca(e.target.value)}
                 placeholder="Buscar por apelido, nome, grupo, CNPJ/CPF ou telefone"
                 className={inputCls + ' pl-9 bg-white'} />
        </div>
        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl w-fit">
          {[['ativos', 'Ativos'], ['inativos', 'Inativos'], ['todos', 'Todos']].map(([v, l]) => (
            <button key={v} onClick={() => setFiltro(v)} className={tabCls(filtro === v)}>{l}</button>
          ))}
        </div>
      </div>

      {erro && <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm mb-4">{erro}</div>}

      {(carregando || (sincronizando && clientes.length === 0)) && (
        <div className="flex flex-col items-center justify-center py-20 text-primary gap-3">
          <i className="fas fa-spinner fa-spin text-4xl"></i>
          <p>{sincronizando ? 'Importando clientes do Bling…' : 'Carregando clientes…'}</p>
        </div>
      )}

      {!carregando && !sincronizando && visiveis.length === 0 && !erro && (
        <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-3">
          <i className="fas fa-users text-5xl"></i>
          <p>{busca ? 'Nenhum cliente encontrado.' : 'Nenhum cliente nesta lista.'}</p>
        </div>
      )}

      <div className="flex flex-col gap-4">
        {secoes.map(({ grupo, clientes: membros }) => (
          <div key={grupo.id} className="bg-white rounded-2xl shadow-sm border border-orange-100 overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3 bg-orange-50/60 border-b border-orange-100">
              <i className="fas fa-object-group text-primary"></i>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-text-dark text-sm truncate">
                  {grupo.nome} <span className="font-normal text-gray-400">· {membros.length} filia{membros.length !== 1 ? 'is' : 'l'}</span>
                </p>
                <ChipsDestaques lista={grupo.destaques ?? []} />
              </div>
              <button onClick={() => setModalGrupo(grupo.id)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white text-primary hover:bg-orange-100 text-xs font-semibold transition-colors cursor-pointer border border-orange-200">
                <i className="fas fa-edit"></i><span className="hidden sm:inline">Editar grupo</span>
              </button>
            </div>
            <div className="divide-y divide-gray-100">
              {membros.map(c => (
                <LinhaCliente key={c.id} c={c} grupos={grupos} emGrupo onEditar={setModal} onSituacao={alternarSituacao} />
              ))}
            </div>
          </div>
        ))}

        {semGrupo.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 divide-y divide-gray-100">
            {semGrupo.map(c => (
              <LinhaCliente key={c.id} c={c} grupos={grupos} onEditar={setModal} onSituacao={alternarSituacao} />
            ))}
          </div>
        )}
      </div>

      {modal && (
        <ModalCliente id={modal} grupos={grupos} onClose={fecharModal} onSaved={handleSaved} showToast={showToast} />
      )}
      {(modalGrupo === 'novo' || grupos.some(g => g.id === modalGrupo)) && (
        <ModalGrupo grupo={grupos.find(g => g.id === modalGrupo) ?? null} clientes={validos} grupos={grupos}
                    onClose={fecharModalGrupo} onSaved={handleGrupoSalvo} onExcluido={handleGrupoExcluido} showToast={showToast} />
      )}
    </>
  )
}
