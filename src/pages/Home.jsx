import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { obterCatalogo } from '../lib/catalogo.js'
import { linkWhatsApp, WHATSAPP_SITE, LINK_WHATSAPP_SITE } from '../lib/contato.js'
import NavKit from '../kit/NavKit.jsx'
import FooterKit from '../kit/FooterKit.jsx'
import { fotoCloudinary } from '../kit/fotos.js'
import TileProduto, { SEM_FOTO } from '../kit/TileProduto.jsx'

/* Página: produto (kit de design, public/kit). Sorteio: hero product, nav-cards, close-word,
   footer-dark, ritmo brand-band, botões solid, logo da marca; momentos word-highlight (#marca)
   e picture-develops (#sobre). Cada seção tem uma ou duas telas de altura. */

const LINK_ATACADO = linkWhatsApp(WHATSAPP_SITE, 'Olá! Gostaria de receber a tabela de atacado da Cangaço.')
const FOTO = {
  equipe:  'https://res.cloudinary.com/dykq5hssj/image/upload/v1776792184/ixbell0vliqw0ruc609r.jpg',
  mascote: 'https://res.cloudinary.com/dykq5hssj/image/upload/v1777558297/pohun0fdg1tgepde9byf.jpg',
  castanha: 'https://res.cloudinary.com/dykq5hssj/image/upload/v1776792532/rcjlxrpesrwpg855ne82.jpg',
}
export default function Home() {
  const [produtos, setProdutos] = useState(null)

  useEffect(() => {
    // O catálogo já vem só com os produtos visíveis no site
    obterCatalogo()
      .then(c => setProdutos(c.produtos.filter(p => p.imagem && p.imagem !== SEM_FOTO).slice(0, 8)))
      .catch(err => { console.warn('catálogo', err); setProdutos([]) })
  }, [])

  const linha1 = produtos?.slice(0, 4) ?? []
  const linha2 = produtos?.slice(4, 8) ?? []

  return (
    <>
      <NavKit naHome />
      <main id="top">
        <section className="hero hero--product" data-enter aria-labelledby="hero-h">
          <div className="wrap"><div className="hero-text hero__in">
            <div className="hero__head">
              <div>
                <h1 id="hero-h">Petiscos do Nordeste para o seu mercado</h1>
                <p className="hero__lead">Torresmo pururuca, castanha de caju assada, cajuína, mel e cachaça, em pacotes para casa e fardos para revenda. Pacote de torresmo de 30 g a R$ 5,00.</p>
              </div>
              <div className="btn-row">
                <Link className="btn btn--primary" to="/produtos">Fazer pedido</Link>
                <a className="btn btn--secondary" href={LINK_ATACADO} target="_blank" rel="noopener noreferrer">Pedir tabela de atacado</a>
              </div>
            </div>
            <div className="hero__stage">
              <img src="/img/hero-linha.jpg" alt="Produtos Cangaço lado a lado: torresmo pururuca de 30 g, castanha de caju de 25 g, cajuína, cachaça Vale do Riachão ouro e pote de torresmo de 300 g" style={{ '--ly-pos': '50% 50%' }} {...{ fetchpriority: 'high' }} width="3000" height="1180" data-source="client" data-subject="linha de produtos Cangaço" />
            </div>
          </div></div>
        </section>

        <section className="section g2" id="linha" aria-labelledby="linha-h">
          <div className="wrap">
            <div className="group">
              <div className="section-head section-head--row">
                <div>
                  <h2 id="linha-h">Torresmo, castanha e bebidas. <span className="muted">Preço por unidade.</span></h2>
                </div>
                <Link className="link" to="/produtos">Ver todos os produtos</Link>
              </div>
              <div className="grid">
                {linha1.map(p => <TileProduto key={p.id} p={p} />)}
              </div>
            </div>
            <div className="grid">
              {linha2.map(p => <TileProduto key={p.id} p={p} />)}
            </div>
          </div>
        </section>

        <section className="section statement" id="marca" data-moment="word-highlight" aria-label="A marca">
          <div className="wrap">
            <p className="t-label">A marca</p>
            <p className="mo-wh__text">A Cangaço nasceu de uma família apaixonada pela comida <strong>nordestina</strong>. Hoje vende torresmo pururuca, castanha de caju assada, cajuína, mel de São Raimundo Nonato e cachaça, para casa e para a prateleira do seu mercado.</p>
          </div>
        </section>

        <section className="section" id="sobre" aria-labelledby="sobre-h">
          <div className="wrap">
            <div className="grid">
              <div className="span-5 stack-5">
                <h2 id="sobre-h">Torresmo e castanha feitos pela equipe Cangaço</h2>
                <p className="t-lead">Torresmo, castanha e as outras receitas da casa são preparados pela nossa equipe, em processos artesanais e sem aditivos desnecessários.</p>
                <p className="t-lead">Quem atende o seu pedido no WhatsApp é a mesma equipe que prepara os produtos.</p>
                <p><a className="link" href={LINK_WHATSAPP_SITE} target="_blank" rel="noopener noreferrer">Falar com a equipe</a></p>
              </div>
              <figure className="develop span-6 start-7" data-moment="picture-develops">
                <img src={fotoCloudinary(FOTO.equipe, 1400)} alt="Equipe da Cangaço na produção, de touca e uniforme" width="1600" height="1200" loading="lazy" data-source="client" data-subject="equipe Cangaço" />
              </figure>
            </div>
          </div>
        </section>

        <section className="section ground-brand" id="atacado" aria-labelledby="atacado-h">
          <div className="wrap">
            <div className="grid grid--top atacado">
              <div className="span-5">
                <div className="stack-5">
                  <h2 id="atacado-h">Petiscos no atacado para mercados</h2>
                  <p className="t-lead">Mercados, atacarejos e conveniências compram com preço por quantidade e recebem nota fiscal eletrônica. Mande a lista pelo WhatsApp e respondemos com a tabela.</p>
                  <p><a className="link" href={LINK_ATACADO} target="_blank" rel="noopener noreferrer">Pedir tabela de atacado</a></p>
                </div>
              </div>
              <figure className="atacado__alto span-6 start-7">
                <img src={fotoCloudinary(FOTO.mascote, 1100)} alt="Duas pessoas ao lado do mascote cacto da Cangaço, com pacotes de torresmo e de castanha numa banca" width="1086" height="1448" loading="lazy" data-source="client" data-subject="produtos Cangaço com o mascote" />
              </figure>
            </div>
          </div>
        </section>

        <section className="section" id="perguntas" aria-labelledby="perguntas-h">
          <div className="wrap">
            <div className="grid grid--top">
              <div className="span-5 stack-5">
                <h2 id="perguntas-h">Perguntas sobre pedidos</h2>
                <p className="t-lead">O que mais perguntam antes do primeiro pedido.</p>
                <p><a className="link" href={LINK_WHATSAPP_SITE} target="_blank" rel="noopener noreferrer">Perguntar no WhatsApp</a></p>
                <figure className="perguntas__foto">
                  <img src={fotoCloudinary(FOTO.castanha, 700, 'ar_1:1,c_fill,g_center')} alt="Castanhas de caju assadas em volta do pacote Cangaço" width="700" height="700" loading="lazy" data-source="client" data-subject="castanha de caju Cangaço" />
                </figure>
              </div>
              <div className="faq span-6 start-7">
                <details open>
                  <summary>Como faço um pedido?</summary>
                  <p>Escolha os produtos na página Produtos, coloque no carrinho e envie a lista pelo WhatsApp ou por e-mail. Respondemos com o total e combinamos o restante por lá.</p>
                </details>
                <details open>
                  <summary>Vocês vendem para mercados e revendedores?</summary>
                  <p>Sim. Atendemos mercados, atacarejos e conveniências com preço por quantidade. Peça a tabela de atacado pelo WhatsApp.</p>
                </details>
                <details open>
                  <summary>Os preços do site valem para o atacado?</summary>
                  <p>Não. Os preços do site são de varejo; no atacado o preço cai conforme a quantidade.</p>
                </details>
                <details open>
                  <summary>Vocês emitem nota fiscal?</summary>
                  <p>Sim. Emitimos NF-e para pedidos de empresas com CNPJ.</p>
                </details>
                <details open>
                  <summary>Onde vejo todos os produtos?</summary>
                  <p>Na página Produtos, com foto, peso e preço de cada um.</p>
                </details>
              </div>
            </div>
          </div>
        </section>
      </main>
      <FooterKit naHome />
    </>
  )
}
