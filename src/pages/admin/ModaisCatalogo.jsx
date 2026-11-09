import { useState } from 'react'
import { collection, addDoc, updateDoc, doc, serverTimestamp } from 'firebase/firestore'
import { db } from '../../lib/firebase.js'
import { useRascunho, mudou } from '../../hooks/useRascunho.js'
import Modal from '../../components/Modal.jsx'
import DropzoneImagem, { useUploadImagem } from '../../components/DropzoneImagem.jsx'
import VinculoBling from './VinculoBling.jsx'
import { lerNumero } from '../../../shared/formato.js'
import { inputCls, labelCls } from '../../components/estilos.js'

// Janelas do Catálogo e da página Site: produto, produto no site, imagem do slider, confirmar exclusão.

const FECHAR_SEM_SALVAR = 'Fechar sem salvar? O que foi digitado será perdido.'
// Pergunta antes de fechar só se algo mudou em relação ao que veio do banco
const perguntarSe = alterado => () => (alterado() ? FECHAR_SEM_SALVAR : null)

/* ── Editor de faixas de atacado ── */
function FaixasEditor({ atacado, setAtacado, preco }) {
  const precoNum = lerNumero(preco)
  return (
    <div className="flex flex-col gap-2">
      {atacado.map((faixa, i) => {
        const precoFaixa = lerNumero(faixa.preco)
        return (
          <div key={i} className="flex gap-2 items-end">
            <div className="flex-1">
              {i === 0 && <label className="block mb-1 text-xs font-semibold text-gray-500">Qtd. mínima</label>}
              <input type="number" min="2" step="1" placeholder="Ex: 150"
                value={faixa.qtdMinima}
                onChange={e => setAtacado(prev => prev.map((t, j) => j === i ? { ...t, qtdMinima: e.target.value } : t))}
                className={inputCls} />
            </div>
            <div className="flex-1">
              {i === 0 && <label className="block mb-1 text-xs font-semibold text-gray-500">Preço unit. (R$)</label>}
              <input type="text" inputMode="decimal" placeholder="Ex: 2,90"
                value={faixa.preco}
                onChange={e => setAtacado(prev => prev.map((t, j) => j === i ? { ...t, preco: e.target.value } : t))}
                className={inputCls} />
            </div>
            {precoNum > 0 && precoFaixa > 0 && (
              <div className="pb-2.5 text-xs font-semibold text-green-600 whitespace-nowrap">
                {Math.round((1 - precoFaixa / precoNum) * 100)}% off
              </div>
            )}
            <button type="button" aria-label="Remover faixa"
                    onClick={() => setAtacado(prev => prev.filter((_, j) => j !== i))}
                    className="pb-2.5 text-red-400 hover:text-red-600 transition-colors cursor-pointer bg-transparent border-none">
              <i className="fas fa-trash text-sm"></i>
            </button>
          </div>
        )
      })}
      <button type="button"
              onClick={() => setAtacado(prev => [...prev, { qtdMinima: '', preco: '' }])}
              className="flex items-center gap-2 text-sm text-primary hover:text-dark-brown font-semibold cursor-pointer bg-transparent border-none w-fit">
        <i className="fas fa-plus"></i> Adicionar faixa
      </button>
    </div>
  )
}

// Faixas preenchidas → números ordenados. Lança erro com mensagem se alguma estiver errada.
export function normalizarFaixas(atacado) {
  return atacado
    .filter(t => String(t.qtdMinima ?? '').trim() || String(t.preco ?? '').trim())
    .map(t => {
      const qtdMinima = lerNumero(t.qtdMinima)
      const preco = lerNumero(t.preco)
      if (!Number.isInteger(qtdMinima) || qtdMinima < 2) throw new Error('Faixa de atacado: a quantidade mínima precisa ser um número inteiro a partir de 2.')
      if (!Number.isFinite(preco) || preco < 0) throw new Error('Faixa de atacado: preço inválido.')
      return { qtdMinima, preco }
    })
    .sort((a, b) => a.qtdMinima - b.qtdMinima)
}

// Preço digitado (aceita vírgula) → número, ou erro com mensagem
function lerPreco(valor, nome, { obrigatorio = true } = {}) {
  if (!String(valor ?? '').trim()) {
    if (obrigatorio) throw new Error(`Informe o ${nome}.`)
    return null
  }
  const n = lerNumero(valor)
  if (!Number.isFinite(n) || n < 0) throw new Error(`${nome[0].toUpperCase()}${nome.slice(1)} inválido: use números, com vírgula ou ponto para centavos.`)
  return Math.round(n * 100) / 100
}

const Divisor = ({ texto }) => (
  <div className="relative flex items-center my-1">
    <div className="flex-1 border-t border-gray-200"></div>
    <span className="px-3 text-xs text-gray-400 bg-white">{texto}</span>
    <div className="flex-1 border-t border-gray-200"></div>
  </div>
)

function Botoes({ onClose, salvando, rotulo }) {
  return (
    <div className="flex justify-end gap-3 pt-2">
      <button type="button" onClick={onClose}
              className="px-5 py-2.5 border-2 border-gray-300 rounded-lg text-sm font-semibold text-text-dark hover:border-primary hover:text-primary transition-colors cursor-pointer">
        Cancelar
      </button>
      <button type="submit" disabled={salvando}
              className="px-6 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-dark-brown transition-colors disabled:opacity-60 cursor-pointer flex items-center gap-2">
        <i className={`fas ${salvando ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
        {salvando ? 'Salvando…' : rotulo}
      </button>
    </div>
  )
}

const CaixaErro = ({ erro }) => erro
  ? <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm" role="alert">{erro}</div>
  : null

const Interruptor = ({ checked, onChange, children }) => (
  <label className="flex items-center gap-3 cursor-pointer select-none">
    <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="sr-only" />
    <span className="toggle-switch"></span>
    <span className="text-sm text-text-dark">{children}</span>
  </label>
)

/* ── Produto no Site (preço varejo + faixas) ── */
export function ModalProdutoSite({ produto, onClose, onSaved }) {
  const r = campo => `rascunho:site:${produto.id}:${campo}`
  const [preco,   setPreco]   = useRascunho(r('preco'), produto.preco ?? '')
  const [atacado, setAtacado] = useRascunho(r('atacado'), produto.atacado?.length ? produto.atacado : [])
  const [erro,    setErro]    = useState('')
  const [salvando, setSalvando] = useState(false)

  async function salvar(e) {
    e.preventDefault()
    if (salvando) return
    setErro('')
    let dados
    try {
      const precoNum = lerPreco(preco, 'preço de varejo')
      dados = {
        preco:   precoNum,
        atacado: normalizarFaixas(atacado),
        atualizadoEm: serverTimestamp(),
        ...(precoNum !== Number(produto.preco) && { precoAtualizadoEm: serverTimestamp() }),
      }
    } catch (err) { setErro(err.message); return }
    setSalvando(true)
    try {
      await updateDoc(doc(db, 'produtos', produto.id), dados)
      onSaved({ ...produto, ...dados })
      onClose()
    } catch (err) {
      console.error(err)
      setErro('Não foi possível salvar. Verifique a internet e tente de novo.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal titulo="Produto no Site" onClose={onClose} largura="max-w-lg"
           confirmarAoFechar={perguntarSe(() => mudou([preco, atacado], [produto.preco ?? '', produto.atacado?.length ? produto.atacado : []]))}>
      <form onSubmit={salvar} className="p-5 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <img src={produto.imagem || '/img/logocacto.svg'} alt={produto.nome}
               className="w-16 h-16 rounded-lg object-cover shrink-0"
               onError={e => { e.target.src = '/img/logocacto.svg' }} />
          <p className="font-bold text-text-dark text-sm">{produto.nome}</p>
        </div>
        <div>
          <label className={labelCls}>Preço Varejo (R$) *</label>
          <input type="text" inputMode="decimal" value={preco} onChange={e => setPreco(e.target.value)}
                 required placeholder="25,90" className={inputCls} />
        </div>
        <Divisor texto="Faixas de Atacado (opcional)" />
        <FaixasEditor atacado={atacado} setAtacado={setAtacado} preco={preco} />
        <p className="text-xs text-gray-400">Essas alterações também valem no Catálogo.</p>
        <CaixaErro erro={erro} />
        <Botoes onClose={onClose} salvando={salvando} rotulo="Salvar" />
      </form>
    </Modal>
  )
}

/* ── Produto (Catálogo) ── */
export function ModalProduto({ produto, onClose, onSaved }) {
  const r = campo => `rascunho:produto:${produto?.id ?? 'novo'}:${campo}`
  const [nome,         setNome]        = useRascunho(r('nome'),         produto?.nome         ?? '')
  const [preco,        setPreco]       = useRascunho(r('preco'),        produto?.preco        ?? '')
  const [precoAtacado, setPrecoAtacado]= useRascunho(r('precoAtacado'), produto?.precoAtacado ?? '')
  const [qtdFardo,     setQtdFardo]    = useRascunho(r('qtdFardo'),     produto?.qtdFardo     ?? '')
  const [descricao,    setDescricao]   = useRascunho(r('descricao'),    produto?.descricao    ?? '')
  const [destaque,     setDestaque]    = useRascunho(r('destaque'),     produto?.destaque     ?? false)
  const [ativo,        setAtivo]       = useRascunho(r('ativo'),        produto?.ativo !== false)
  const [atacado,      setAtacado]     = useRascunho(r('atacado'), produto?.atacado?.length ? produto.atacado : [])
  const [blingProduto, setBlingProduto] = useRascunho(r('blingProduto'),
    produto?.blingProdutoId ? { id: produto.blingProdutoId, nome: produto.blingProdutoNome ?? '' } : null
  )
  const imagem = useUploadImagem(produto?.imagem)
  const [erro,     setErro]     = useState('')
  const [salvando, setSalvando] = useState(false)

  async function salvar(e) {
    e.preventDefault()
    if (salvando) return
    setErro('')
    let dados
    try {
      if (!nome.trim()) throw new Error('Informe o nome do produto.')
      const precoNum = lerPreco(preco, 'preço de varejo')
      const fardo = String(qtdFardo ?? '').trim() ? lerNumero(qtdFardo) : null
      if (fardo !== null && (!Number.isInteger(fardo) || fardo < 2)) throw new Error('Unidades por fardo: use um número inteiro a partir de 2 (ou deixe vazio).')
      dados = {
        nome:         nome.trim().slice(0, 200),
        descricao:    descricao.trim().slice(0, 2000),
        preco:        precoNum,
        precoAtacado: lerPreco(precoAtacado, 'preço de atacado', { obrigatorio: false }),
        qtdFardo:     fardo,
        destaque,
        ativo,
        blingProdutoId:   blingProduto?.id ?? null,
        blingProdutoNome: blingProduto?.nome ?? null,
        atacado: normalizarFaixas(atacado),
        atualizadoEm: serverTimestamp(),
        ...((!produto?.id || precoNum !== Number(produto?.preco)) && { precoAtualizadoEm: serverTimestamp() }),
      }
    } catch (err) { setErro(err.message); return }

    setSalvando(true)
    try {
      dados.imagem = await imagem.enviarSeEscolhida('/img/logocacto.svg')
      if (produto?.id) {
        await updateDoc(doc(db, 'produtos', produto.id), dados)
        onSaved({ ...produto, ...dados })
      } else {
        dados.criadoEm = serverTimestamp()
        dados.exibirNoSite = false
        const ref = await addDoc(collection(db, 'produtos'), dados)
        onSaved({ id: ref.id, ...dados, criadoEm: new Date() })
      }
      onClose()
    } catch (err) {
      console.error(err)
      setErro(err.message?.startsWith('Erro no envio') || err.message?.includes('Cloudinary') || err.message?.includes('imagem')
        ? err.message
        : 'Não foi possível salvar. Verifique a internet e tente de novo.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal titulo={produto ? 'Editar Produto' : 'Novo Produto'} onClose={onClose}
           confirmarAoFechar={perguntarSe(() => imagem.temArquivoNovo() || mudou(
             [nome, preco, precoAtacado, qtdFardo, descricao, destaque, ativo, atacado, blingProduto?.id ?? null],
             [produto?.nome ?? '', produto?.preco ?? '', produto?.precoAtacado ?? '', produto?.qtdFardo ?? '', produto?.descricao ?? '',
              produto?.destaque ?? false, produto?.ativo !== false, produto?.atacado?.length ? produto.atacado : [], produto?.blingProdutoId ?? null]))}>
      <form onSubmit={salvar} className="p-5 flex flex-col gap-4">
        <div>
          <label className={labelCls}>Nome do Produto *</label>
          <input type="text" value={nome} onChange={e => setNome(e.target.value)}
                 required placeholder="Ex: Castanha de Caju — 250g" className={inputCls} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Preço Varejo (R$) *</label>
            <input type="text" inputMode="decimal" value={preco} onChange={e => setPreco(e.target.value)}
                   required placeholder="25,90" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>
              Preço Atacado (R$)
              <span className="ml-1 text-[11px] font-normal text-gray-400">só ADM</span>
            </label>
            <input type="text" inputMode="decimal" value={precoAtacado} onChange={e => setPrecoAtacado(e.target.value)}
                   placeholder="18,00" className={inputCls} />
          </div>
        </div>

        <div>
          <label className={labelCls}>
            Unidades por fardo
            <span className="ml-1 text-[11px] font-normal text-gray-400">opcional — vira atalho de quantidade nos pedidos</span>
          </label>
          <input type="number" value={qtdFardo} onChange={e => setQtdFardo(e.target.value)}
                 step="1" min="2" placeholder="Ex: 12" className={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Descrição</label>
          <textarea value={descricao} onChange={e => setDescricao(e.target.value)}
                    rows={3} placeholder="Descrição do produto..." className={inputCls + ' resize-y'} />
        </div>

        <div>
          <label className={labelCls}>
            Produto no Bling
            <span className="ml-1 text-[11px] font-normal text-gray-400">necessário para criar pedidos e notas</span>
          </label>
          <VinculoBling valor={blingProduto} onChange={setBlingProduto} inputCls={inputCls} />
        </div>

        <div>
          <label className={labelCls}>Imagem do Produto</label>
          <DropzoneImagem upload={imagem} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Interruptor checked={destaque} onChange={setDestaque}>Destaque na página inicial</Interruptor>
          <Interruptor checked={ativo} onChange={setAtivo}>Produto ativo</Interruptor>
        </div>

        <Divisor texto="Faixas de Atacado (opcional)" />
        <FaixasEditor atacado={atacado} setAtacado={setAtacado} preco={preco} />

        <CaixaErro erro={erro} />
        <Botoes onClose={onClose} salvando={salvando || imagem.enviando} rotulo="Salvar Produto" />
      </form>
    </Modal>
  )
}

/* ── Imagem do slider ── */
export function ModalSlide({ slide, onClose, onSaved }) {
  const r = campo => `rascunho:slide:${slide?.id ?? 'novo'}:${campo}`
  const [titulo, setTitulo] = useRascunho(r('titulo'), slide?.titulo ?? '')
  const [ordem,  setOrdem]  = useRascunho(r('ordem'),  slide?.ordem  ?? 0)
  const [ativo,  setAtivo]  = useRascunho(r('ativo'),  slide?.ativo !== false)
  const imagem = useUploadImagem(slide?.imagem)
  const [erro,     setErro]     = useState('')
  const [salvando, setSalvando] = useState(false)

  async function salvar(e) {
    e.preventDefault()
    if (salvando) return
    setErro('')
    if (!slide?.imagem && !imagem.temArquivoNovo()) { setErro('Selecione uma imagem.'); return }
    const ordemNum = String(ordem).trim() === '' ? 0 : lerNumero(ordem)
    if (!Number.isInteger(ordemNum) || ordemNum < 0) { setErro('Ordem: use um número inteiro a partir de 0.'); return }
    setSalvando(true)
    try {
      const dados = {
        imagem: await imagem.enviarSeEscolhida(''),
        titulo: titulo.trim().slice(0, 200),
        ordem: ordemNum, ativo,
        atualizadoEm: serverTimestamp(),
      }
      if (slide?.id) {
        await updateDoc(doc(db, 'slider', slide.id), dados)
        onSaved({ ...slide, ...dados })
      } else {
        dados.criadoEm = serverTimestamp()
        const ref = await addDoc(collection(db, 'slider'), dados)
        onSaved({ id: ref.id, ...dados, criadoEm: new Date() })
      }
      onClose()
    } catch (err) {
      console.error(err)
      setErro(err.message || 'Não foi possível salvar. Verifique a internet e tente de novo.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal titulo={slide?.id ? 'Editar Imagem' : 'Nova Imagem do Slider'} onClose={onClose} largura="max-w-lg"
           confirmarAoFechar={perguntarSe(() => imagem.temArquivoNovo() || mudou([titulo, ordem, ativo], [slide?.titulo ?? '', slide?.ordem ?? 0, slide?.ativo !== false]))}>
      <form onSubmit={salvar} className="p-5 flex flex-col gap-4">
        <div>
          <label className={labelCls}>Imagem *</label>
          <DropzoneImagem upload={imagem} icone="fa-image" alturaMinima={140} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Título (opcional)</label>
            <input type="text" value={titulo} onChange={e => setTitulo(e.target.value)}
                   placeholder="Ex: Castanha de Caju" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Ordem</label>
            <input type="number" value={ordem} onChange={e => setOrdem(e.target.value)}
                   min="0" step="1" placeholder="0" className={inputCls} />
          </div>
        </div>
        <Interruptor checked={ativo} onChange={setAtivo}>Imagem ativa no slider</Interruptor>
        <CaixaErro erro={erro} />
        <Botoes onClose={onClose} salvando={salvando || imagem.enviando} rotulo="Salvar Imagem" />
      </form>
    </Modal>
  )
}

/* ── Confirmar exclusão ── */
export function ModalConfirmar({ titulo, onConfirm, onClose }) {
  return (
    <Modal titulo="Confirmar Exclusão" onClose={onClose} largura="max-w-sm">
      <div className="px-5 py-5 text-center">
        <i className="fas fa-exclamation-triangle text-yellow-500 text-4xl mb-3 block"></i>
        <p className="text-text-dark mb-1">Tem certeza que deseja excluir <strong>{titulo}</strong>?</p>
        <p className="text-sm text-gray-400">Esta ação não pode ser desfeita.</p>
      </div>
      <div className="flex gap-3 px-5 pb-5">
        <button onClick={onClose}
                className="flex-1 py-2.5 border-2 border-gray-300 rounded-lg text-sm font-semibold text-text-dark hover:border-primary hover:text-primary transition-colors cursor-pointer">
          Cancelar
        </button>
        <button onClick={onConfirm}
                className="flex-1 py-2.5 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700 transition-colors cursor-pointer flex items-center justify-center gap-2">
          <i className="fas fa-trash"></i> Excluir
        </button>
      </div>
    </Modal>
  )
}
