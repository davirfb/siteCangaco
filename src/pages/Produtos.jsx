import { useEffect, useState } from 'react'
import { obterCatalogo } from '../lib/catalogo.js'
import { linkWhatsApp, WHATSAPP_SITE } from '../lib/contato.js'
import NavKit from '../kit/NavKit.jsx'
import FooterKit from '../kit/FooterKit.jsx'
import TileProduto from '../kit/TileProduto.jsx'

const LINK_ATACADO = linkWhatsApp(WHATSAPP_SITE, 'Olá! Gostaria de receber a tabela de atacado da Cangaço.')

export default function Produtos() {
  const [produtos, setProdutos] = useState([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState(false)
  const [gerandoPDF, setGerandoPDF] = useState(false)

  useEffect(() => {
    // Já vem só com os produtos visíveis, em ordem de cadastro
    obterCatalogo()
      .then(c => setProdutos(c.produtos))
      .catch(err => { console.error(err); setErro(true) })
      .finally(() => setLoading(false))
  }, [])

  async function baixarCatalogo() {
    setGerandoPDF(true)
    try {
      // O gerador de PDF só é baixado quando alguém pede o catálogo
      const { gerarCatalogoPDF } = await import('../utils/gerarPDF.js')
      await gerarCatalogoPDF(produtos)
    } finally {
      setGerandoPDF(false)
    }
  }

  return (
    <>
      <NavKit />
      <main id="top">
        {/* A lista cresce com o catálogo: esta seção tem a altura do que mostra */}
        <section className="section secao-livre" aria-labelledby="produtos-h">
          <div className="wrap">
            <div className="section-head section-head--row">
              <div>
                <h1 id="produtos-h" className="t-h2">Produtos Cangaço</h1>
                <p className="t-lead">Preços de varejo, por unidade. No atacado o preço cai conforme a quantidade: peça a tabela pelo WhatsApp.</p>
              </div>
              <div className="btn-row">
                <button type="button" className="btn btn--secondary" onClick={baixarCatalogo} disabled={gerandoPDF || produtos.length === 0}>
                  {gerandoPDF ? 'Gerando o catálogo…' : 'Baixar catálogo em PDF'}
                </button>
                <a className="btn btn--secondary" href={LINK_ATACADO} target="_blank" rel="noopener noreferrer">Pedir tabela de atacado</a>
              </div>
            </div>

            {loading && <p className="muted" role="status">Carregando os produtos…</p>}
            {!loading && erro && (
              <p role="alert">Estamos em manutenção e não conseguimos carregar os produtos agora. Tente de novo em alguns minutos ou fale com a gente pelo WhatsApp.</p>
            )}
            {!loading && !erro && produtos.length === 0 && <p>Nenhum produto disponível no momento.</p>}
            {!loading && !erro && produtos.length > 0 && (
              <div className="grid lista-produtos">
                {produtos.map(p => <TileProduto key={p.id} p={p} />)}
              </div>
            )}
          </div>
        </section>
      </main>
      <FooterKit />
    </>
  )
}
