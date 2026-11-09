// Formatação e pequenas utilidades usadas pelo site (src/) e pelo servidor (api/).

export const DIA_MS = 24 * 60 * 60 * 1000
const FUSO = 'America/Sao_Paulo'

// Valor em reais: "R$ 10,50". Valor inválido vira "R$ 0,00".
export const brl = v => `R$ ${(Number.isFinite(Number(v)) ? Number(v) : 0).toFixed(2).replace('.', ',')}`

// Data de Brasília em YYYY-MM-DD, somando (ou subtraindo) dias. "base": outro momento (ms) em vez de agora.
export const dataISO = (dias = 0, base = Date.now()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date(base + dias * DIA_MS))

// "YYYY-MM-DD" que existe no calendário (recusa 2026-13-45, 2026-02-30...)
export function dataValida(iso) {
  // Anos de 2000 a 2099: evita "0000-01-01" e datas digitadas com o ano errado
  if (typeof iso !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(iso)) return false
  const d = new Date(`${iso}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso
}

// "YYYY-MM-DD" → "31/12/2026"
export const dataBR = iso => iso ? new Date(`${String(iso).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR') : '—'

// Milissegundos → "31/12/26 14:05"
export const dataHoraBR = (ms, vazio = 'nunca') =>
  ms ? new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : vazio

// Minúsculas e sem acento, para buscas
export const semAcento = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export const soDigitos = v => String(v ?? '').replace(/\D/g, '')

export const esperar = ms => new Promise(r => setTimeout(r, ms))

// Número a partir de texto digitado, no jeito brasileiro. Vazio ou inválido → NaN.
//   "10,50" → 10.5 · "1.234,56" → 1234.56 · "1.500" → 1500 (ponto de milhar) · "10.5" → 10.5 · "R$ 5" → 5
export function lerNumero(v) {
  if (typeof v === 'number') return v
  const t = String(v ?? '').trim().replace(/^R\$/i, '').replace(/\s/g, '')
  // Com vírgula: vírgula é o decimal e pontos (antes dela) são milhar: "1.234,56"
  if (t.includes(',')) return /^-?\d{1,3}(\.\d{3})*,\d+$|^-?\d+,\d+$|^-?\d+,$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : NaN
  // Só pontos separando grupos de 3 dígitos: é milhar ("1.500", "12.000.000"). Começando com 0 ("0.500") é decimal.
  if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''))
  // Número simples com ponto decimal opcional ("10", "10.5"); nada de "1e3", "0x10"
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN
}
