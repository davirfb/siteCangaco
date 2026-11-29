// Regras da prospecção no mapa, usadas pelo servidor (api/prospeccao.js) e pela tela (src/pages/vendas).

// Tipos de estabelecimento que a Cangaço procura, como etiquetas do OpenStreetMap
// (https://wiki.openstreetmap.org/wiki/Map_features): [chave, valores aceitos].
export const CATEGORIAS = {
  mercados:     { nome: 'Supermercados e mercadinhos', filtros: [['shop', ['supermarket', 'grocery', 'wholesale']]] },
  conveniencia: { nome: 'Conveniências',               filtros: [['shop', ['convenience']]] },
  acougues:     { nome: 'Açougues',                    filtros: [['shop', ['butcher']]] },
  restaurantes: { nome: 'Restaurantes',                filtros: [['amenity', ['restaurant']]] },
  bares:        { nome: 'Bares e botecos',             filtros: [['amenity', ['bar', 'pub', 'biergarten']]] },
}

// Nome em português de cada valor do OpenStreetMap (para mostrar o tipo do lugar)
export const TIPOS_OSM = {
  supermarket: 'Supermercado', grocery: 'Mercadinho', wholesale: 'Atacado', convenience: 'Conveniência',
  butcher: 'Açougue', restaurant: 'Restaurante', bar: 'Bar', pub: 'Bar', biergarten: 'Bar',
}

export const STATUS = {
  novo:    { nome: 'Não contatado',  cor: '#6b7280' },
  futuro:  { nome: 'Futuro cliente', cor: '#f59e0b' },
  aceitou: { nome: 'Aceitou',        cor: '#16a34a' },
  recusou: { nome: 'Recusou',        cor: '#dc2626' },
}

export const RAIO_MIN_M = 100
export const RAIO_MAX_M = 10000 // o servidor gratuito do OpenStreetMap demora (ou recusa) em áreas maiores
export const MAX_RESULTADOS = 400 // por busca (cabe num lote do Firestore, que aceita até 500 gravações)

// Distância em metros entre dois pontos { lat, lng } (fórmula de Haversine)
export function distanciaM(a, b) {
  const rad = x => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

// Ordem de visita: sempre o mais próximo do ponto atual (bom o bastante para até 10 paradas)
export function ordenarRota(origem, pontos) {
  const restantes = [...pontos]
  const ordem = []
  let atual = origem
  while (restantes.length) {
    let melhor = 0
    restantes.forEach((p, i) => { if (distanciaM(atual, p) < distanciaM(atual, restantes[melhor])) melhor = i })
    atual = restantes.splice(melhor, 1)[0]
    ordem.push(atual)
  }
  return ordem
}

// Link do Google Maps com a rota passando pelos prospects escolhidos, na ordem dada.
// Sem origem: o Google Maps parte da localização atual de quem abrir.
// shortcut: o app do Google Maps aceita no máximo 9 paradas no meio; acima disso, dividir em mais de uma rota.
export const MAX_PARADAS = 10
export function linkRota(pontos) {
  if (!pontos.length) return null
  const coord = p => `${p.lat},${p.lng}`
  const destino = pontos[pontos.length - 1]
  const meio = pontos.slice(0, -1)
  const params = new URLSearchParams({ api: '1', destination: coord(destino), travelmode: 'driving' })
  if (meio.length) params.set('waypoints', meio.map(coord).join('|'))
  return `https://www.google.com/maps/dir/?${params}`
}
