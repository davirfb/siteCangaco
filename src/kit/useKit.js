import { useEffect, useState } from 'react'

// Visual do site público (kit de design em public/kit). O CSS e os scripts do kit mexem em
// html, body, h1, a, main... por isso só ficam ligados enquanto uma página pública está aberta:
// ao entrar no painel admin, tudo é retirado e o admin continua com o Tailwind de sempre.

const FONTES = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,400..700&family=Figtree:wght@400..600&display=swap'
const CSS = ['/kit/system.css', '/kit/ui/cards.css', '/kit/motion/motion.css', '/kit/layout/layout.css']

// Paleta da marca (laranja do logo, marrom e creme) e a tipografia, como o kit imprimiu (start.mjs brand)
const RAIZ = `:root {
  --p-bg: #faf6ee; --p-surface: #f1e9da; --p-ink: #2b1d17; --p-muted: #6d615a;
  --p-accent: #d2691e; --p-accent-ink: #111111; --p-action: #d2691e; --p-action-ink: #111111;
  --p-inv-bg: #2b1d17; --p-inv-surface: #372a23; --p-inv-ink: #faf6ee; --p-inv-muted: #a59c94;
  --p-inv-accent: #d2691e; --p-inv-accent-ink: #111111; --p-inv-action: #d2691e; --p-inv-action-ink: #111111;
  --font-display: "Bricolage Grotesque", system-ui, sans-serif;
  --font-text: "Figtree", system-ui, sans-serif;
  --display-weight: 400;
  --display-tracking: -0.03em;
  --display-tracking-xl: -0.04em;
  --display-stretch: 96%;
}`

const HTML_ATTRS = { 'data-type': 'product', 'data-radius': 'soft', 'data-buttons': 'solid', 'data-motion': '' }
const METAS = { 'site-kind': 'other', 'page-type': 'product' }

function adicionar(tag, attrs) {
  const el = document.createElement(tag)
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v))
  el.dataset.kit = ''
  document.head.appendChild(el)
  return el
}

// Liga o kit e devolve true quando o CSS carregou (antes disso a página não aparece, para não piscar sem estilo)
export function useKit() {
  const [pronto, setPronto] = useState(false)

  useEffect(() => {
    const html = document.documentElement
    const langAntes = html.lang
    html.lang = 'pt-BR'
    Object.entries(HTML_ATTRS).forEach(([k, v]) => html.setAttribute(k, v))
    // a entrada do hero: as palavras esperam o motion.js em vez de piscar (o kit tira isso sozinho em 700 ms)
    html.classList.add('m-enter', 'mo-js')
    const t1 = setTimeout(() => html.classList.add('m-enter-done'), 700)
    const t2 = setTimeout(() => html.classList.add('mo-safe'), 2500)

    Object.entries(METAS).forEach(([name, content]) => adicionar('meta', { name, content }))
    adicionar('link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' })
    adicionar('link', { rel: 'stylesheet', href: FONTES })
    const carregando = CSS.map(href => new Promise(ok => {
      const link = adicionar('link', { rel: 'stylesheet', href })
      link.onload = ok
      link.onerror = ok // sem o CSS a página ainda abre, só sem o visual
    }))
    const estilo = adicionar('style', {})
    estilo.textContent = RAIZ

    let vivo = true
    Promise.all(carregando).then(() => { if (vivo) setPronto(true) })

    return () => {
      vivo = false
      clearTimeout(t1); clearTimeout(t2)
      document.querySelectorAll('head > [data-kit]').forEach(el => el.remove())
      html.lang = langAntes
      Object.keys(HTML_ATTRS).forEach(k => html.removeAttribute(k))
      html.classList.remove('m-enter', 'm-enter-done', 'mo-js', 'mo-safe')
      // marcas que os scripts do kit põem no <html>
      Object.keys(html.dataset).forEach(k => delete html.dataset[k])
    }
  }, [])

  return pronto
}

// Scripts do kit (menu do celular, barra de ações, hover, entrada do hero, momentos).
// Rodam de novo a cada página pública, depois que ela aparece na tela.
let modulos = null
export async function iniciarScriptsKit() {
  const url = caminho => new URL(caminho, window.location.origin).href
  if (!modulos) {
    // O primeiro import já roda o init de cada script (a página já carregou)
    modulos = Promise.all([
      import(/* @vite-ignore */ url('/kit/system.js')),
      import(/* @vite-ignore */ url('/kit/motion/motion.js')),
      import(/* @vite-ignore */ url('/kit/layout/layout.js')),
    ])
    return modulos
  }
  const [sistema, movimento, layout] = await modulos
  sistema.default?.init?.()
  movimento.default?.init?.()
  layout.default?.init?.()
}
