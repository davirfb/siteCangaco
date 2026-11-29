import { useEffect, useRef, useState, useMemo } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '../../lib/firebase.js'
import { api } from '../../lib/api.js'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useRascunho } from '../../hooks/useRascunho.js'
import { ehEmailAdmin } from '../../../shared/admins.js'
import { CATEGORIAS, STATUS, RAIO_MIN_M, RAIO_MAX_M, distanciaM, ordenarRota, linkRota, MAX_PARADAS } from '../../../shared/prospeccao.js'
import Modal from '../../components/Modal.jsx'
import Toast, { useToast } from '../../components/Toast.jsx'
import { inputCls, labelCls } from '../../components/estilos.js'

const CENTRO_BRASIL = { lat: -14.235, lng: -51.925 }
const km = m => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`)
const dataHora = ms => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const soDigitos = s => String(s ?? '').replace(/\D/g, '')
const linkWhatsApp = tel => { const d = soDigitos(tel).replace(/^55(?=\d{10,11}$)/, ''); return d.length >= 10 ? `https://wa.me/55${d}` : null }
// Abre o lugar no Google Maps (no celular, abre o app): grátis, não usa chave
const linkGoogleMaps = p => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`
// Alça para arrastar a área (divIcon: o ícone padrão do Leaflet depende de imagens que o Vite não copia)
const ICONE_CENTRO = L.divIcon({
  className: '',
  html: '<div style="width:26px;height:26px;border-radius:50%;background:#d2691e;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);cursor:move"></div>',
  iconSize: [26, 26], iconAnchor: [13, 13],
})

export default function Mapa() {
  const navigate = useNavigate()
  const { toast, showToast } = useToast()
  const [logado, setLogado] = useState(false)
  const [prospects, setProspects] = useState({})
  const [buscas, setBuscas] = useState([])
  // Área e filtros ficam guardados neste aparelho: ao voltar, o mapa abre onde estava
  const [area, setArea] = useRascunho('admin:mapa:area', { centro: null, raio: 2000 })
  const [categorias, setCategorias] = useRascunho('admin:mapa:categorias', Object.keys(CATEGORIAS))
  const [filtroStatus, setFiltroStatus] = useRascunho('admin:mapa:status', Object.keys(STATUS))
  const [rota, setRota] = useState([])
  const [selecionado, setSelecionado] = useState(null)
  const [buscando, setBuscando] = useState(false)
  const [modoManual, setModoManual] = useState(false)
  const [novoPonto, setNovoPonto] = useState(null)

  const divMapa = useRef(null)
  const g = useRef({ mapa: null, circulo: null, alca: null, marcadores: new Map() })
  const [mapaPronto, setMapaPronto] = useState(false)
  const modoManualRef = useRef(false)
  modoManualRef.current = modoManual

  // Só admins (mesma conferência do painel)
  useEffect(() => onAuthStateChanged(auth, user => {
    if (!user || !ehEmailAdmin(user.email) || !user.emailVerified) { navigate('/admin', { replace: true }); return }
    setLogado(true)
  }), [navigate])

  useEffect(() => {
    if (!logado) return
    api('/prospeccao')
      .then(r => { setProspects(Object.fromEntries(r.prospects.map(p => [p.id, p]))); setBuscas(r.buscas) })
      .catch(err => showToast(err.message, 'error'))
  }, [logado, showToast])

  // Cria o mapa (OpenStreetMap), o círculo e a alça de arrastar uma vez
  useEffect(() => {
    if (!logado || !divMapa.current) return
    const centro = area.centro ?? CENTRO_BRASIL
    const mapa = L.map(divMapa.current).setView([centro.lat, centro.lng], area.centro ? 14 : 4)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(mapa)
    const circulo = L.circle([centro.lat, centro.lng], { radius: area.raio, color: '#d2691e', weight: 2, fillOpacity: 0.08, interactive: false }).addTo(mapa)
    const alca = L.marker([centro.lat, centro.lng], { draggable: true, icon: ICONE_CENTRO, title: 'Arraste para mover a área', zIndexOffset: 1000 }).addTo(mapa)
    alca.on('drag', () => circulo.setLatLng(alca.getLatLng()))
    alca.on('dragend', () => { const { lat, lng } = alca.getLatLng(); setArea(a => ({ ...a, centro: { lat, lng } })) })
    // Clique no mapa: leva a área até lá (ou marca o local do cadastro manual)
    mapa.on('click', e => {
      const ponto = { lat: e.latlng.lat, lng: e.latlng.lng }
      if (modoManualRef.current) { setNovoPonto(ponto); setModoManual(false); return }
      setArea(a => ({ ...a, centro: ponto }))
    })
    g.current = { mapa, circulo, alca, marcadores: new Map() }
    setMapaPronto(true)
    if (!area.centro) irParaMinhaLocalizacao()
    return () => { mapa.remove(); setMapaPronto(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o mapa é criado uma vez; depois "area" só move o círculo
  }, [logado])

  // A área guardada é a fonte: círculo e alça acompanham
  useEffect(() => {
    const { circulo, alca } = g.current
    if (!mapaPronto || !area.centro) return
    circulo.setLatLng([area.centro.lat, area.centro.lng]).setRadius(area.raio)
    alca.setLatLng([area.centro.lat, area.centro.lng])
  }, [area, mapaPronto])

  function moverArea(ponto, raio) {
    setArea(a => ({ centro: ponto, raio: raio ?? a.raio }))
    g.current.mapa?.setView([ponto.lat, ponto.lng], Math.max(g.current.mapa.getZoom(), 14))
  }

  function irParaMinhaLocalizacao() {
    if (!navigator.geolocation) return showToast('Este aparelho não informa a localização.', 'error')
    navigator.geolocation.getCurrentPosition(
      pos => moverArea({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => showToast('Não foi possível pegar sua localização. Clique no mapa para escolher a área.', 'error'),
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const visiveis = useMemo(() => Object.values(prospects).filter(p => filtroStatus.includes(p.status ?? 'novo')), [prospects, filtroStatus])

  // Marcadores: um por prospect visível, com a cor da situação
  useEffect(() => {
    const { mapa, marcadores } = g.current
    if (!mapaPronto) return
    const ids = new Set(visiveis.map(p => p.id))
    for (const [id, m] of marcadores) if (!ids.has(id)) { m.remove(); marcadores.delete(id) }
    for (const p of visiveis) {
      const cor = STATUS[p.status ?? 'novo'].cor
      const anterior = marcadores.get(p.id)
      if (anterior) { anterior.setStyle({ fillColor: cor }); continue }
      const m = L.circleMarker([p.lat, p.lng], { radius: 8, color: '#ffffff', weight: 2, fillColor: cor, fillOpacity: 1 })
        .bindTooltip(p.nome || p.tipoNome || 'Sem nome')
        .on('click', () => setSelecionado(p.id))
        .addTo(mapa)
      marcadores.set(p.id, m)
    }
  }, [visiveis, mapaPronto])

  // Lista ao lado: os prospects dentro do círculo, do mais perto ao mais longe
  const naArea = useMemo(() => {
    if (!area.centro) return []
    return visiveis
      .map(p => ({ ...p, distancia: distanciaM(area.centro, p) }))
      .filter(p => p.distancia <= area.raio)
      .sort((a, b) => a.distancia - b.distancia)
  }, [visiveis, area])

  async function buscar() {
    if (!area.centro) return showToast('Clique no mapa para escolher a área.', 'error')
    if (!categorias.length) return showToast('Marque ao menos um tipo de estabelecimento.', 'error')
    setBuscando(true)
    try {
      const r = await api('/prospeccao', { method: 'POST', body: { acao: 'buscar', ...area.centro, raio: area.raio, categorias } })
      setProspects(prev => ({ ...prev, ...Object.fromEntries(r.prospects.map(p => [p.id, p])) }))
      setBuscas(prev => [r.busca, ...prev].slice(0, 20))
      showToast(`${r.busca.total} encontrados, ${r.busca.novos} novos.`)
    } catch (err) { showToast(err.message, 'error') }
    finally { setBuscando(false) }
  }

  const atualizar = p => setProspects(prev => ({ ...prev, [p.id]: { ...prev[p.id], ...p } }))
  const alternar = (lista, setLista, item) => setLista(lista.includes(item) ? lista.filter(x => x !== item) : [...lista, item])

  function alternarRota(id) {
    if (!rota.includes(id) && rota.length >= MAX_PARADAS) return showToast(`No máximo ${MAX_PARADAS} paradas por rota.`, 'error')
    alternar(rota, setRota, id)
  }

  function abrirRota() {
    const pontos = rota.map(id => prospects[id]).filter(Boolean)
    const ordem = ordenarRota(area.centro ?? pontos[0], pontos)
    window.open(linkRota(ordem), '_blank', 'noopener')
  }

  const prospectAberto = selecionado ? prospects[selecionado] : null

  return (
    <div className="h-dvh flex flex-col bg-gray-50 text-text-dark">
      <header className="bg-dark-brown text-white px-4 py-3 flex items-center justify-between shadow-md z-10">
        <div className="flex items-center gap-3">
          <Link to="/admin/dashboard" className="text-white/80 hover:text-white" aria-label="Voltar ao painel"><i className="fas fa-arrow-left"></i></Link>
          <span className="font-semibold text-sm">Prospecção</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={irParaMinhaLocalizacao} className="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg text-xs cursor-pointer border-none text-white">
            <i className="fas fa-location-crosshairs"></i> <span className="hidden sm:inline">Minha localização</span>
          </button>
          <button onClick={() => { setModoManual(m => !m) }}
                  className={`px-3 py-1.5 rounded-lg text-xs cursor-pointer border-none text-white ${modoManual ? 'bg-primary' : 'bg-white/10 hover:bg-white/20'}`}>
            <i className="fas fa-map-pin"></i> <span className="hidden sm:inline">{modoManual ? 'Cancelar' : 'Adicionar manual'}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col-reverse md:flex-row min-h-0">
        {/* Painel: busca, filtros, lista e rota */}
        <aside className="md:w-96 h-[45dvh] md:h-auto overflow-y-auto bg-white border-t md:border-t-0 md:border-r border-gray-200 p-4 space-y-4">
          <section className="space-y-2">
            <p className="text-xs text-gray-500">Arraste a bolinha laranja (ou clique no mapa) para escolher a área e ajuste o raio abaixo.</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(CATEGORIAS).map(([id, c]) => (
                <label key={id} className={`text-xs px-2.5 py-1.5 rounded-full border cursor-pointer ${categorias.includes(id) ? 'bg-orange-50 border-primary text-primary' : 'border-gray-300 text-gray-500'}`}>
                  <input type="checkbox" className="sr-only" checked={categorias.includes(id)} onChange={() => alternar(categorias, setCategorias, id)} />
                  {c.nome}
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm">
              Raio
              <input type="range" min={RAIO_MIN_M} max={RAIO_MAX_M} step={100} value={area.raio} className="flex-1 accent-primary"
                     onChange={e => {
                       const raio = Number(e.target.value)
                       setArea(a => ({ ...a, raio }))
                       // Afasta/aproxima o mapa para o círculo inteiro caber na tela
                       if (area.centro) g.current.mapa?.fitBounds(L.latLng(area.centro.lat, area.centro.lng).toBounds(raio * 2))
                     }} aria-label="Raio da busca" />
              <span className="w-16 text-right text-xs">{km(area.raio)}</span>
            </label>
            <button onClick={buscar} disabled={buscando || !area.centro}
                    className="w-full py-2.5 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-dark-brown disabled:opacity-60 cursor-pointer border-none">
              <i className={`fas ${buscando ? 'fa-spinner fa-spin' : 'fa-search'}`}></i> {buscando ? 'Buscando no mapa…' : 'Buscar nesta área'}
            </button>
          </section>

          <section className="flex flex-wrap gap-2" aria-label="Filtrar por situação">
            {Object.entries(STATUS).map(([id, s]) => (
              <label key={id} className={`text-xs px-2.5 py-1 rounded-full border cursor-pointer flex items-center gap-1.5 ${filtroStatus.includes(id) ? 'border-gray-400' : 'border-gray-200 opacity-50'}`}>
                <input type="checkbox" className="sr-only" checked={filtroStatus.includes(id)} onChange={() => alternar(filtroStatus, setFiltroStatus, id)} />
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.cor }}></span>{s.nome}
              </label>
            ))}
          </section>

          {rota.length > 0 && (
            <section className="bg-orange-50 border border-orange-200 rounded-lg p-3 flex items-center justify-between gap-2">
              <span className="text-sm"><b>{rota.length}</b> parada(s) na rota</span>
              <div className="flex gap-2">
                <button onClick={() => setRota([])} className="text-xs text-gray-500 bg-transparent border-none cursor-pointer">Limpar</button>
                <button onClick={abrirRota} className="text-xs px-3 py-1.5 bg-primary text-white rounded-lg border-none cursor-pointer">
                  <i className="fas fa-route"></i> Abrir no Google Maps
                </button>
              </div>
            </section>
          )}

          <section>
            <h2 className="text-sm font-bold mb-2">{naArea.length} na área</h2>
            {naArea.length === 0 && <p className="text-xs text-gray-500">Nenhum estabelecimento aqui ainda. Clique em “Buscar nesta área”.</p>}
            <ul className="divide-y divide-gray-100">
              {naArea.map(p => (
                <li key={p.id} className="py-2 flex items-start gap-2">
                  <input type="checkbox" checked={rota.includes(p.id)} onChange={() => alternarRota(p.id)} className="mt-1 accent-primary" aria-label={`Incluir ${p.nome} na rota`} />
                  <button onClick={() => { setSelecionado(p.id); g.current.mapa?.panTo([p.lat, p.lng]) }}
                          className="flex-1 text-left bg-transparent border-none cursor-pointer p-0">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: STATUS[p.status ?? 'novo'].cor }}></span>
                      {p.nome || 'Sem nome'}
                    </span>
                    <span className="block text-xs text-gray-500">{p.tipoNome || CATEGORIAS[p.categoria]?.nome || 'Cadastro manual'} · {km(p.distancia)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <details>
            <summary className="text-sm font-bold cursor-pointer">Buscas feitas ({buscas.length})</summary>
            <ul className="mt-2 space-y-1">
              {buscas.map((b, i) => (
                <li key={b.id ?? i}>
                  <button onClick={() => moverArea({ lat: b.lat, lng: b.lng }, b.raio)}
                          className="w-full text-left text-xs bg-transparent border-none cursor-pointer p-1 hover:bg-gray-50 rounded">
                    {b.em ? dataHora(b.em) : ''} · {b.por} · {km(b.raio)} · {b.total} achados ({b.novos} novos)
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </aside>

        <div className="flex-1 relative min-h-0">
          <div ref={divMapa} className="absolute inset-0 isolate" />
          {modoManual && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] bg-dark-brown text-white text-sm px-4 py-2 rounded-lg shadow" role="status">
              Clique no mapa onde fica o estabelecimento
            </div>
          )}
        </div>
      </div>

      {prospectAberto && (
        <ModalProspect p={prospectAberto} onClose={() => setSelecionado(null)} onSalvo={atualizar} showToast={showToast}
                       naRota={rota.includes(prospectAberto.id)} alternarRota={() => alternarRota(prospectAberto.id)} />
      )}
      {novoPonto && (
        <ModalManual ponto={novoPonto} onClose={() => setNovoPonto(null)} showToast={showToast}
                     onSalvo={p => { atualizar(p); setNovoPonto(null); setSelecionado(p.id) }} />
      )}
      <Toast {...toast} />
    </div>
  )
}

/* ── Ficha do prospect: dados, anotações e registro de contato ── */
function ModalProspect({ p, onClose, onSalvo, showToast, naRota, alternarRota }) {
  const [extras, setExtras] = useState({ pessoas: p.pessoas ?? '', sobre: p.sobre ?? '', contato: p.contato ?? '' })
  const [contato, setContato] = useState({ status: p.status === 'novo' ? 'futuro' : p.status ?? 'futuro', detalhes: '' })
  const [salvando, setSalvando] = useState(false)
  const whats = linkWhatsApp(p.telefone)

  async function enviar(corpo, msg) {
    setSalvando(true)
    try { onSalvo(await api('/prospeccao', { method: 'POST', body: corpo })); showToast(msg); return true }
    catch (err) { showToast(err.message, 'error'); return false }
    finally { setSalvando(false) }
  }

  return (
    <Modal titulo={p.nome || 'Sem nome'} onClose={onClose}>
      <div className="p-5 space-y-5 text-sm">
        <div className="space-y-1">
          <p className="text-gray-500">{p.tipoNome || CATEGORIAS[p.categoria]?.nome || 'Cadastro manual'}</p>
          {p.horario && <p><i className="fas fa-clock w-5 text-gray-400"></i>{p.horario}</p>}
          {p.endereco && <p><i className="fas fa-map-marker-alt w-5 text-gray-400"></i>{p.endereco}</p>}
          {p.telefone && (
            <p><i className="fas fa-phone w-5 text-gray-400"></i><a href={`tel:${soDigitos(p.telefone)}`} className="text-primary">{p.telefone}</a>
              {whats && <a href={whats} target="_blank" rel="noopener noreferrer" className="ml-3 text-green-600"><i className="fab fa-whatsapp"></i> WhatsApp</a>}
            </p>
          )}
          {p.site && <p><i className="fas fa-globe w-5 text-gray-400"></i><a href={p.site} target="_blank" rel="noopener noreferrer" className="text-primary break-all">{p.site}</a></p>}
          <div className="flex gap-3 pt-1">
            <a href={linkGoogleMaps(p)} target="_blank" rel="noopener noreferrer" className="text-primary text-xs">Ver no Google Maps</a>
            <button onClick={alternarRota} className="text-primary text-xs bg-transparent border-none cursor-pointer p-0">{naRota ? 'Tirar da rota' : 'Incluir na rota'}</button>
          </div>
        </div>

        <form className="space-y-3" onSubmit={e => { e.preventDefault(); enviar({ acao: 'salvar', prospect: { ...p, ...extras } }, 'Anotações salvas.') }}>
          <div><label className={labelCls} htmlFor="pr-pessoas">Pessoas (dono, comprador, gerente)</label>
            <input id="pr-pessoas" className={inputCls} value={extras.pessoas} onChange={e => setExtras({ ...extras, pessoas: e.target.value })} /></div>
          <div><label className={labelCls} htmlFor="pr-contato">Outro contato</label>
            <input id="pr-contato" className={inputCls} value={extras.contato} onChange={e => setExtras({ ...extras, contato: e.target.value })} /></div>
          <div><label className={labelCls} htmlFor="pr-sobre">Sobre</label>
            <textarea id="pr-sobre" rows={3} className={inputCls} value={extras.sobre} onChange={e => setExtras({ ...extras, sobre: e.target.value })} /></div>
          <button type="submit" disabled={salvando} className="px-4 py-2 border-2 border-gray-300 rounded-lg text-sm font-semibold hover:border-primary cursor-pointer bg-white disabled:opacity-60">Salvar anotações</button>
        </form>

        <form className="space-y-3 border-t border-gray-100 pt-4" onSubmit={async e => {
          e.preventDefault()
          if (await enviar({ acao: 'registrar', id: p.id, ...contato }, 'Contato registrado.')) setContato(c => ({ ...c, detalhes: '' }))
        }}>
          <h3 className="font-bold">Registrar contato</h3>
          <div className="flex flex-wrap gap-2">
            {Object.entries(STATUS).filter(([id]) => id !== 'novo').map(([id, s]) => (
              <label key={id} className={`text-xs px-3 py-1.5 rounded-full border-2 cursor-pointer ${contato.status === id ? 'font-semibold' : 'border-gray-200'}`}
                     style={contato.status === id ? { borderColor: s.cor, color: s.cor } : undefined}>
                <input type="radio" name="pr-status" className="sr-only" checked={contato.status === id} onChange={() => setContato({ ...contato, status: id })} />
                {s.nome}
              </label>
            ))}
          </div>
          <div><label className={labelCls} htmlFor="pr-detalhes">Detalhes da venda</label>
            <textarea id="pr-detalhes" rows={3} className={inputCls} placeholder="O que foi conversado, produtos, quantidades, quando voltar…"
                      value={contato.detalhes} onChange={e => setContato({ ...contato, detalhes: e.target.value })} /></div>
          <button type="submit" disabled={salvando} className="px-5 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-dark-brown disabled:opacity-60 cursor-pointer border-none">Registrar</button>
        </form>

        {p.historico?.length > 0 && (
          <div className="border-t border-gray-100 pt-4">
            <h3 className="font-bold mb-2">Histórico</h3>
            <ul className="space-y-2">
              {[...p.historico].reverse().map((h, i) => (
                <li key={i} className="text-xs">
                  <span className="font-semibold" style={{ color: STATUS[h.status]?.cor }}>{STATUS[h.status]?.nome}</span>
                  <span className="text-gray-500"> · {dataHora(h.em)} · {h.por}</span>
                  {h.detalhes && <p className="whitespace-pre-wrap mt-0.5">{h.detalhes}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  )
}

/* ── Cadastro manual: estabelecimento que não está no mapa ── */
function ModalManual({ ponto, onClose, onSalvo, showToast }) {
  const [f, setF] = useState({ nome: '', categoria: '', endereco: '', telefone: '', site: '', pessoas: '', contato: '', sobre: '' })
  const [salvando, setSalvando] = useState(false)
  const campo = (id, rotulo, props = {}) => (
    <div><label className={labelCls} htmlFor={`pm-${id}`}>{rotulo}</label>
      <input id={`pm-${id}`} className={inputCls} value={f[id]} onChange={e => setF({ ...f, [id]: e.target.value })} {...props} /></div>
  )

  async function salvar(e) {
    e.preventDefault()
    setSalvando(true)
    try { onSalvo(await api('/prospeccao', { method: 'POST', body: { acao: 'salvar', prospect: { ...f, ...ponto } } })); showToast('Estabelecimento adicionado.') }
    catch (err) { showToast(err.message, 'error') }
    finally { setSalvando(false) }
  }

  return (
    <Modal titulo="Adicionar estabelecimento" onClose={onClose} confirmarAoFechar={() => (f.nome ? 'Fechar sem salvar?' : null)}>
      <form onSubmit={salvar} className="p-5 space-y-3">
        {campo('nome', 'Nome *', { required: true, autoFocus: true })}
        <div><label className={labelCls} htmlFor="pm-categoria">Tipo</label>
          <select id="pm-categoria" className={inputCls} value={f.categoria} onChange={e => setF({ ...f, categoria: e.target.value })}>
            <option value="">Outro</option>
            {Object.entries(CATEGORIAS).map(([id, c]) => <option key={id} value={id}>{c.nome}</option>)}
          </select></div>
        {campo('endereco', 'Endereço / referência')}
        {campo('telefone', 'Telefone', { type: 'tel' })}
        {campo('site', 'Site ou Instagram (https://…)', { type: 'url' })}
        {campo('pessoas', 'Pessoas (dono, comprador, gerente)')}
        {campo('contato', 'Outro contato')}
        <div><label className={labelCls} htmlFor="pm-sobre">Sobre</label>
          <textarea id="pm-sobre" rows={3} className={inputCls} value={f.sobre} onChange={e => setF({ ...f, sobre: e.target.value })} /></div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-5 py-2.5 border-2 border-gray-300 rounded-lg text-sm font-semibold cursor-pointer bg-white">Cancelar</button>
          <button type="submit" disabled={salvando} className="px-6 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-dark-brown disabled:opacity-60 cursor-pointer border-none">
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
