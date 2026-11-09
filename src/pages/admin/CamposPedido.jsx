import { useState, useEffect, useRef } from 'react'
import { formatarDocumento, nomeExibicao, filtrarClientes, ordenarClientes } from '../../lib/clientes.js'
import { precoDe } from '../../lib/criarPedido.js'
import { brl, semAcento } from '../../../shared/formato.js'
import { inputCls } from '../../components/estilos.js'

// Campos do Criar Pedido: escolher produto (com imagem e preço) e buscar cliente.


/* ── Lista de produtos com imagem ── */
export function EscolherProduto({ produtos, valor, tabela, onEscolher }) {
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca]   = useState('')
  const ref = useRef(null)

  useEffect(() => {
    const fora = e => { if (ref.current && !ref.current.contains(e.target)) setAberto(false) }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [])

  const lista = produtos.filter(p => !busca.trim() || semAcento(p.nome).includes(semAcento(busca).trim()))
  const sel = produtos.find(p => p.id === valor)
  const Img = ({ p }) => (
    <img src={p.imagem || '/img/logocacto.svg'} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0 bg-gray-100"
         onError={e => { e.target.src = '/img/logocacto.svg' }} />
  )
  const Preco = ({ p }) => (
    <span className="text-right shrink-0 leading-tight">
      <span className="block text-xs font-semibold text-text-dark">{brl(precoDe(p, tabela))}</span>
      <span className="block text-[10px] text-gray-400">
        {tabela === 'atacado' ? (p.precoAtacado != null ? 'atacado' : 'varejo (sem atacado)') : 'varejo'}
      </span>
    </span>
  )

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAberto(a => !a)}
              className="w-full flex items-center gap-3 px-3 py-2 border-2 border-gray-200 rounded-lg bg-white text-left cursor-pointer hover:border-primary min-h-[46px]">
        {sel ? (
          <>
            <Img p={sel} />
            <span className="flex-1 min-w-0 text-sm font-semibold text-text-dark truncate">{sel.nome}</span>
            <Preco p={sel} />
          </>
        ) : <span className="flex-1 text-sm text-gray-400">Selecione um produto…</span>}
        <i className={`fas fa-chevron-${aberto ? 'up' : 'down'} text-gray-400 text-xs`}></i>
      </button>

      {aberto && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
          <div className="p-2 border-b border-gray-100">
            <input autoFocus value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar produto"
                   className="w-full px-3 py-2 border-2 border-gray-200 rounded-lg text-sm focus:outline-none focus:border-primary" />
          </div>
          <div className="max-h-80 overflow-y-auto">
            {lista.length === 0 && <p className="px-3 py-3 text-sm text-gray-400">Nenhum produto encontrado.</p>}
            {lista.map(p => (
              <button type="button" key={p.id}
                      onClick={() => { onEscolher(p.id); setAberto(false); setBusca('') }}
                      className={`w-full flex items-center gap-3 px-3 py-2 text-left cursor-pointer border-none hover:bg-orange-50 ${p.id === valor ? 'bg-orange-50' : 'bg-white'}`}>
                <Img p={p} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-text-dark truncate">{p.nome}</span>
                  {(p.qtdFardo > 1 || !p.blingProdutoId) && (
                    <span className="block text-[10px] text-gray-400">
                      {p.qtdFardo > 1 && <>fardo {p.qtdFardo} un</>}
                      {p.qtdFardo > 1 && !p.blingProdutoId && ' · '}
                      {!p.blingProdutoId && <span className="text-red-500">sem Bling</span>}
                    </span>
                  )}
                </span>
                <Preco p={p} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/* ── Autocompletar de cliente ── */
export function BuscaCliente({ clientes, grupos, texto, setTexto, onEscolher, onNovo, carregando }) {
  const [aberto, setAberto] = useState(false)
  const [ativo, setAtivo]   = useState(0)
  const ref = useRef(null)

  useEffect(() => {
    const fora = e => { if (ref.current && !ref.current.contains(e.target)) setAberto(false) }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [])

  const ativos = clientes.filter(c => c.situacao !== 'I' && c.situacao !== 'E')
  const sugestoes = texto.trim() ? ordenarClientes(filtrarClientes(ativos, texto, grupos)).slice(0, 8) : []
  const nomeGrupo = id => grupos.find(g => g.id === id)?.nome

  function tecla(e) {
    if (!sugestoes.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo(i => Math.min(i + 1, sugestoes.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setAtivo(i => Math.max(i - 1, 0)) }
    if (e.key === 'Enter')     { e.preventDefault(); onEscolher(sugestoes[ativo]); setAberto(false) }
  }

  return (
    <div ref={ref} className="relative">
      <div className="relative">
        <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"></i>
        <input value={texto}
               onChange={e => { setTexto(e.target.value); setAberto(true); setAtivo(0) }}
               onFocus={() => setAberto(true)} onKeyDown={tecla}
               placeholder={carregando ? 'Carregando clientes…' : 'Digite apelido, nome, CNPJ ou telefone'}
               className={inputCls + ' pl-9'} />
      </div>
      {aberto && texto.trim() && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
          {sugestoes.map((c, i) => (
            <button type="button" key={c.id}
                    onMouseDown={e => { e.preventDefault(); onEscolher(c); setAberto(false) }}
                    onMouseEnter={() => setAtivo(i)}
                    className={`w-full text-left px-3 py-2 cursor-pointer border-none ${i === ativo ? 'bg-orange-50' : 'bg-white'}`}>
              <span className="block text-sm font-semibold text-text-dark truncate">
                {nomeExibicao(c)}
                {c.grupoId && nomeGrupo(c.grupoId) && <span className="font-normal text-primary"> · {nomeGrupo(c.grupoId)}</span>}
              </span>
              <span className="block text-xs text-gray-400 truncate">
                {[c.apelido && c.nome, formatarDocumento(c.numeroDocumento), c.municipio].filter(Boolean).join(' · ')}
              </span>
            </button>
          ))}
          {sugestoes.length === 0 && <p className="px-3 py-2 text-sm text-gray-400">Nenhum cliente encontrado.</p>}
          <button type="button" onMouseDown={e => { e.preventDefault(); setAberto(false); onNovo() }}
                  className="w-full text-left px-3 py-2.5 text-sm font-semibold text-primary bg-gray-50 hover:bg-orange-50 cursor-pointer border-none border-t border-gray-100">
            <i className="fas fa-user-plus mr-2"></i>Cadastrar novo cliente no Bling
          </button>
        </div>
      )}
    </div>
  )
}

