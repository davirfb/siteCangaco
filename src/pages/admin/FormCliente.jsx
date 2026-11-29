import { useState, useEffect } from 'react'
import { api } from '../../lib/api.js'
import { useRascunho, lerRascunho, mudou } from '../../hooks/useRascunho.js'
import { formatarDocumento, soDigitos, buscarCep, buscarCnpj } from '../../lib/clientes.js'
import Modal from '../../components/Modal.jsx'
import { documentoValido } from '../../../shared/documento.js'
import { confirmarRepeticao } from '../../lib/confirmar.js'
import { inputCls, labelCls } from '../../components/estilos.js'

// Cadastro e edição de cliente (no Bling + campos só do site), usado em Clientes e no Criar Pedido.


/* ── Campo de destaques (lista de etiquetas) ── */
export function InputDestaques({ valor, onChange, placeholder }) {
  const [texto, setTexto] = useState('')
  function adicionar() {
    const t = texto.trim()
    if (t && !valor.includes(t)) onChange([...valor, t])
    setTexto('')
  }
  return (
    <div>
      {valor.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {valor.map(d => (
            <span key={d} className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-800">
              <i className="fas fa-star text-[10px]"></i>{d}
              <button type="button" onClick={() => onChange(valor.filter(x => x !== d))}
                      className="w-4 h-4 flex items-center justify-center rounded-full hover:bg-yellow-200 cursor-pointer border-none bg-transparent text-yellow-800">
                <i className="fas fa-times text-[9px]"></i>
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <input value={texto} onChange={e => setTexto(e.target.value)}
               onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); adicionar() } }}
               placeholder={placeholder} className={inputCls} />
        <button type="button" onClick={adicionar} disabled={!texto.trim()}
                className="shrink-0 px-3 rounded-lg bg-yellow-50 text-yellow-800 hover:bg-yellow-100 text-sm font-semibold cursor-pointer border-none disabled:opacity-50">
          <i className="fas fa-plus"></i>
        </button>
      </div>
    </div>
  )
}

export const ChipsDestaques = ({ lista }) => lista.length > 0 && (
  <div className="flex flex-wrap gap-1 mt-1">
    {lista.map(d => (
      <span key={d} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-yellow-100 text-yellow-800">
        <i className="fas fa-star text-[8px]"></i>{d}
      </span>
    ))}
  </div>
)

// Converte a ficha do Bling no formato do formulário
function paraForm(c) {
  const g = c?.endereco?.geral ?? {}
  const tipo = c?.tipo ?? 'J'
  return {
    nome:            c?.nome ?? '',
    apelido:         c?.apelido ?? '',
    grupoId:         c?.grupoId ?? '',
    tabelaPreco:     c?.tabelaPreco ?? '',
    destaques:       c?.destaques ?? [],
    fantasia:        c?.fantasia ?? '',
    tipo,
    numeroDocumento: formatarDocumento(c?.numeroDocumento ?? ''),
    indicadorIe:     c?.indicadorIe ?? (tipo === 'J' ? 1 : 9),
    ie:              c?.ie ?? '',
    email:           c?.email ?? '',
    emailNotaFiscal: c?.emailNotaFiscal ?? '',
    telefone:        c?.telefone ?? '',
    celular:         c?.celular ?? '',
    endereco: {
      cep: g.cep ?? '', endereco: g.endereco ?? '', numero: g.numero ?? '', complemento: g.complemento ?? '',
      bairro: g.bairro ?? '', municipio: g.municipio ?? '', uf: g.uf ?? '',
    },
  }
}

/* ── Formulário do cliente ── */
function FormCliente({ id, inicial, grupos, onClose, onSaved, showToast }) {
  const [form, setForm] = useRascunho(`rascunho:cliente:${id}`, inicial)
  // Chave do cadastro novo: reenviar (clique duplo, conexão caiu) não cria outro contato no Bling
  const [chave, setChave] = useRascunho(`rascunho:cliente:${id}:chave`, null)
  useEffect(() => { if (id === 'novo' && !chave) setChave(crypto.randomUUID()) }, [id, chave, setChave])
  const [erro, setErro]       = useState('')
  const [saving, setSaving]   = useState(false)
  const [buscando, setBuscando] = useState('')

  const set   = (campo, valor) => setForm(f => ({ ...f, [campo]: valor }))
  const setEnd = (campo, valor) => setForm(f => ({ ...f, endereco: { ...f.endereco, [campo]: valor } }))

  async function preencherCnpj() {
    setBuscando('cnpj')
    try {
      const r = await buscarCnpj(form.numeroDocumento)
      if (!r) { showToast('CNPJ não encontrado.', 'error'); return }
      setForm(f => ({
        ...f,
        nome:     f.nome     || r.nome,
        fantasia: f.fantasia || r.fantasia,
        email:    f.email    || r.email,
        telefone: f.telefone || r.telefone,
        endereco: Object.fromEntries(Object.entries(f.endereco).map(([k, v]) => [k, v || r.endereco[k] || ''])),
      }))
      showToast('Dados do CNPJ preenchidos. Confira antes de salvar.')
    } catch { showToast('Não foi possível consultar o CNPJ.', 'error') }
    finally { setBuscando('') }
  }

  async function preencherCep() {
    if (soDigitos(form.endereco.cep).length !== 8) return
    setBuscando('cep')
    try {
      const r = await buscarCep(form.endereco.cep)
      if (r) setForm(f => ({ ...f, endereco: { ...f.endereco, ...Object.fromEntries(Object.entries(r).filter(([, v]) => v)) } }))
    } catch { showToast('Não foi possível consultar o CEP (sem internet?). Preencha o endereço à mão.', 'error') }
    finally { setBuscando('') }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setErro('')
    const doc = soDigitos(form.numeroDocumento)
    if (doc && !documentoValido(doc)) {
      setErro('CPF/CNPJ inválido: confira os números.')
      return
    }
    if (!doc && !window.confirm('Cliente sem CPF/CNPJ: não será possível emitir NF-e para ele. Salvar mesmo assim?')) return
    // O tipo de pessoa segue o documento (CPF = física, CNPJ = jurídica)
    const pf = doc.length === 11 ? true : doc.length === 14 ? false : form.tipo !== 'J'
    if (!pf && Number(form.indicadorIe) === 1 && !form.ie.trim()) {
      setErro('Para contribuinte de ICMS, informe a Inscrição Estadual ou escolha "Contribuinte isento" / "Não contribuinte".')
      return
    }
    setSaving(true)
    try {
      const { endereco, ...dados } = form
      // Pessoa física nunca é contribuinte de ICMS
      const resto = pf ? { ...dados, tipo: 'F', indicadorIe: 9, ie: '', fantasia: '' } : { ...dados, tipo: 'J' }
      const corpo = {
        acao: 'salvar',
        cliente: { ...resto, id: id === 'novo' ? undefined : id, chave: id === 'novo' ? chave : undefined, endereco: { geral: endereco } },
      }
      // Cada pergunta é feita no máximo uma vez; as respostas valem juntas no reenvio
      let permitirRepetido = false, forcar = false, salvo
      for (;;) {
        try {
          salvo = await api('/clientes', { method: 'POST', body: {
            ...corpo, ...(forcar && { forcar: true }),
            cliente: { ...corpo.cliente, ...(permitirRepetido && { permitirDocumentoRepetido: true }) },
          } })
          break
        } catch (err) {
          if (err.dados?.documentoRepetido && !permitirRepetido) {
            // Mesmo CPF/CNPJ de outro cliente: pode ser filial, o usuário decide
            if (!window.confirm(`${err.message}\n\nCadastrar outro cliente com o mesmo documento (ex.: outra filial)?`)) throw err
            permitirRepetido = true
          } else if (err.incerto && !forcar) {
            // O cadastro anterior parou no meio: só repete se o usuário conferiu que ele não existe
            if (!confirmarRepeticao(err.message, 'o cliente', 'CADASTRAR')) throw err
            forcar = true
          } else throw err
        }
      }
      onSaved(salvo, id === 'novo')
      onClose()
    } catch (err) {
      setErro(err.message)
    } finally {
      setSaving(false)
    }
  }

  const pj = form.tipo === 'J'

  return (
    <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>Apelido <span className="text-[11px] font-normal text-gray-400">só no site</span></label>
          <input value={form.apelido} onChange={e => set('apelido', e.target.value)}
                 placeholder="Ex: Mercado do João" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Tabela de preço <span className="text-[11px] font-normal text-gray-400">padrão nos pedidos</span></label>
          <select value={form.tabelaPreco || ''} onChange={e => set('tabelaPreco', e.target.value)} className={inputCls}>
            <option value="">Não definida</option>
            <option value="varejo">Varejo</option>
            <option value="atacado">Atacado</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>Tipo de pessoa</label>
          <select value={form.tipo}
                  onChange={e => setForm(f => ({ ...f, tipo: e.target.value, indicadorIe: e.target.value === 'J' ? 1 : 9 }))}
                  className={inputCls}>
            <option value="J">Jurídica (CNPJ)</option>
            <option value="F">Física (CPF)</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>Grupo / rede <span className="text-[11px] font-normal text-gray-400">só no site</span></label>
          <select value={form.grupoId || ''} onChange={e => set('grupoId', e.target.value)} className={inputCls}>
            <option value="">Sem grupo</option>
            {grupos.map(g => <option key={g.id} value={g.id}>{g.nome}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls}>Destaques <span className="text-[11px] font-normal text-gray-400">aparecem nos pedidos</span></label>
          <InputDestaques valor={form.destaques || []} onChange={v => set('destaques', v)} placeholder="Ex: Comprador: Sr. José" />
        </div>
      </div>
      {(() => {
        const g = grupos.find(x => x.id === form.grupoId)
        return g?.destaques?.length > 0 && (
          <div className="text-xs text-gray-500 -mt-2">
            Destaques do grupo <strong>{g.nome}</strong> (valem para todas as filiais): <ChipsDestaques lista={g.destaques} />
          </div>
        )
      })()}

      <div>
        <label className={labelCls}>{pj ? 'CNPJ' : 'CPF'}</label>
        <div className="flex gap-2">
          <input value={form.numeroDocumento}
                 onChange={e => set('numeroDocumento', e.target.value)}
                 onBlur={e => set('numeroDocumento', formatarDocumento(e.target.value))}
                 placeholder={pj ? '00.000.000/0000-00' : '000.000.000-00'} className={inputCls} />
          {pj && (
            <button type="button" onClick={preencherCnpj}
                    disabled={buscando === 'cnpj' || soDigitos(form.numeroDocumento).length !== 14}
                    className="shrink-0 flex items-center gap-2 px-3 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 text-sm font-semibold cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed">
              <i className={`fas ${buscando === 'cnpj' ? 'fa-spinner fa-spin' : 'fa-search'}`}></i>
              <span className="hidden sm:inline">Buscar CNPJ</span>
            </button>
          )}
        </div>
      </div>

      <div>
        <label className={labelCls}>{pj ? 'Razão social' : 'Nome'} *</label>
        <input value={form.nome} onChange={e => set('nome', e.target.value)} required className={inputCls} />
      </div>

      {pj && (
        <div>
          <label className={labelCls}>Nome fantasia</label>
          <input value={form.fantasia} onChange={e => set('fantasia', e.target.value)} className={inputCls} />
        </div>
      )}

      {pj && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Contribuinte de ICMS</label>
            <select value={form.indicadorIe} onChange={e => set('indicadorIe', Number(e.target.value))} className={inputCls}>
              <option value={1}>Contribuinte (tem IE)</option>
              <option value={2}>Contribuinte isento</option>
              <option value={9}>Não contribuinte</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Inscrição estadual</label>
            <input value={form.ie} onChange={e => set('ie', e.target.value)} className={inputCls} />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>Telefone</label>
          <input value={form.telefone} onChange={e => set('telefone', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Celular / WhatsApp</label>
          <input value={form.celular} onChange={e => set('celular', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>E-mail</label>
          <input type="email" value={form.email} onChange={e => set('email', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>E-mail para nota fiscal</label>
          <input type="email" value={form.emailNotaFiscal} onChange={e => set('emailNotaFiscal', e.target.value)} className={inputCls} />
        </div>
      </div>

      <div className="relative flex items-center my-1">
        <div className="flex-1 border-t border-gray-200"></div>
        <span className="px-3 text-xs text-gray-400 bg-white">Endereço</span>
        <div className="flex-1 border-t border-gray-200"></div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="col-span-2 sm:col-span-1">
          <label className={labelCls}>CEP</label>
          <div className="relative">
            <input value={form.endereco.cep} onChange={e => setEnd('cep', e.target.value)} onBlur={preencherCep}
                   placeholder="00000-000" className={inputCls} />
            {buscando === 'cep' && <i className="fas fa-spinner fa-spin absolute right-3 top-1/2 -translate-y-1/2 text-primary"></i>}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-3">
          <label className={labelCls}>Endereço</label>
          <input value={form.endereco.endereco} onChange={e => setEnd('endereco', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Número</label>
          <input value={form.endereco.numero} onChange={e => setEnd('numero', e.target.value)} className={inputCls} />
        </div>
        <div className="sm:col-span-3">
          <label className={labelCls}>Complemento</label>
          <input value={form.endereco.complemento} onChange={e => setEnd('complemento', e.target.value)} className={inputCls} />
        </div>
        <div className="col-span-2">
          <label className={labelCls}>Bairro</label>
          <input value={form.endereco.bairro} onChange={e => setEnd('bairro', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Cidade</label>
          <input value={form.endereco.municipio} onChange={e => setEnd('municipio', e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>UF</label>
          <input value={form.endereco.uf} maxLength={2} onChange={e => setEnd('uf', e.target.value.toUpperCase())} className={inputCls} />
        </div>
      </div>

      <p className="text-xs text-gray-400">As alterações são salvas no Bling. O apelido fica só no site.</p>

      {erro && (
        <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm" role="alert">{erro}</div>
      )}

      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onClose}
                className="px-5 py-2.5 border-2 border-gray-300 rounded-lg text-sm font-semibold text-text-dark hover:border-primary hover:text-primary transition-colors cursor-pointer">
          Cancelar
        </button>
        <button type="submit" disabled={saving}
                className="px-6 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-dark-brown transition-colors disabled:opacity-60 cursor-pointer flex items-center gap-2">
          <i className={`fas ${saving ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
          {saving ? 'Salvando no Bling…' : 'Salvar cliente'}
        </button>
      </div>
    </form>
  )
}

/* ── Modal do cliente (carrega a ficha completa do Bling) ── */
export function ModalCliente({ id, grupos, onClose, onSaved, showToast }) {
  const [inicial, setInicial] = useState(id === 'novo' ? paraForm(null) : null)
  const [erro, setErro] = useState('')
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    if (id === 'novo') return
    api(`/clientes?id=${encodeURIComponent(id)}`)
      .then(c => { setOffline(!!c.offline); setInicial(paraForm(c)) })
      .catch(err => setErro(err.message))
  }, [id])

  return (
    <Modal titulo={id === 'novo' ? 'Novo Cliente' : 'Editar Cliente'} onClose={onClose}
           confirmarAoFechar={() => inicial && mudou(lerRascunho(`rascunho:cliente:${id}`, inicial), inicial)
             ? 'Fechar sem salvar? O que foi digitado será perdido.' : null}>
      {offline && (
        <div className="m-5 mb-0 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg px-4 py-3 text-sm" role="status">
          Bling fora do ar: mostrando a última cópia salva no site. Para salvar alterações, espere o Bling voltar.
        </div>
      )}
      {erro && <div className="m-5 bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm">{erro}</div>}
      {!erro && !inicial && (
        <div className="flex items-center justify-center gap-3 py-16 text-primary">
          <i className="fas fa-spinner fa-spin"></i> Carregando ficha do Bling...
        </div>
      )}
      {inicial && <FormCliente id={id} inicial={inicial} grupos={grupos} onClose={onClose} onSaved={onSaved} showToast={showToast} />}
    </Modal>
  )
}

