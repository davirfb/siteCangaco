import { Link } from 'react-router-dom'
import { LINK_WHATSAPP_SITE } from '../lib/contato.js'

// Último bloco de toda página pública (footer.closing): o fechamento com o nome grande
// (close-word) e o rodapé escuro (footer-dark) com os links e os contatos que a marca usa.
export default function FooterKit({ naHome = false }) {
  const secao = id => (naHome ? `#${id}` : `/#${id}`)
  const ano = new Date().getFullYear()

  return (
    <footer className="footer closing footer--dark ground-inverse" id="contact" aria-labelledby="close-h">
      <div className="wrap">
        <div className="closing__cta close--word">
          <div className="section-head--split">
            <div>
              <h2 id="close-h">Monte o seu pedido no site</h2>
              <p className="t-lead">Escolha os produtos, envie a lista pelo WhatsApp e combinamos o pagamento por lá.</p>
            </div>
            <Link className="btn btn--primary" to="/produtos">
              Fazer pedido<svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path className="m-arrow__stem" d="M1 6h8" /><path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" /></svg>
            </Link>
          </div>
          <p className="close__word" aria-hidden="true">Cangaço</p>
        </div>
        <div className="closing__links">
          <div className="grid">
            <div className="span-4 stack-4">
              <Link className="nav__logo" to="/" aria-label="Cangaço, página inicial">
                <img src="/img/logocangaco.svg" alt="" width="104" height="40" className="footer__logo" />
              </Link>
              <p className="footer__lede">Petiscos e bebidas do Nordeste.</p>
            </div>
            <div className="span-2 footer__col">
              <h3>Produtos</h3>
              <ul>
                <li><Link to="/produtos">Todos os produtos</Link></li>
                <li><a href={secao('linha')}>A linha</a></li>
              </ul>
            </div>
            <div className="span-2 footer__col footer__col--menu">
              <h3>Atacado</h3>
              <ul>
                <li><a href={secao('atacado')}>Para revenda</a></li>
                <li><a href={secao('perguntas')}>Perguntas</a></li>
              </ul>
            </div>
            <div className="span-2 footer__col footer__col--menu">
              <h3>Sobre</h3>
              <ul>
                <li><a href={secao('sobre')}>A equipe</a></li>
                <li><a href="https://www.instagram.com/cangaco.br/" target="_blank" rel="noopener noreferrer">Instagram</a></li>
              </ul>
            </div>
            <div className="span-2 footer__col">
              <h3>Contato</h3>
              <ul>
                <li><a href={LINK_WHATSAPP_SITE} target="_blank" rel="noopener noreferrer">WhatsApp</a></li>
                <li><Link to="/contato">E-mail e formulário</Link></li>
              </ul>
            </div>
          </div>
          <div className="footer__legal">
            <span>&copy; {ano} Cangaço Alimentos</span>
          </div>
        </div>
      </div>
    </footer>
  )
}
