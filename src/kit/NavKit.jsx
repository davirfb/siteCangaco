import { Link } from 'react-router-dom'
import { useCart } from '../components/context/CartContext.jsx'
import { fotoCloudinary } from './fotos.js'

// Cabeçalho fixo do site público (nav-cards): "Produtos" abre três cartões com foto
const CARTOES = [
  { titulo: 'Torresmo', linha: 'Pururuca em pacotes de 30 e 60 g, pote de 300 g', foto: 'https://res.cloudinary.com/dykq5hssj/image/upload/v1776435575/niqyqb9miuq0ifzv8bio.jpg', alt: 'Pacote de torresmo pururuca Cangaço de 30 g' },
  { titulo: 'Castanha de caju', linha: 'Assada, em pacotes de 25 g e potes de 250 g', foto: 'https://res.cloudinary.com/dykq5hssj/image/upload/v1776474238/cv0f9hezqzmq6eovwbof.jpg', alt: 'Pacote de castanha de caju Cangaço de 25 g com castanhas em volta' },
  { titulo: 'Bebidas e mel', linha: 'Cajuína, cachaça Vale do Riachão e mel', foto: 'https://res.cloudinary.com/dykq5hssj/image/upload/v1781292960/wymdqx7ybieke6y82blj.jpg', alt: 'Garrafa de cachaça amburana Vale do Riachão de 600 ml' },
]

// Na Home os links vão para as seções da página; nas outras páginas, para a Home com a seção
export default function NavKit({ naHome = false }) {
  const { count, setAberto } = useCart()
  const secao = id => (naHome ? `#${id}` : `/#${id}`)

  return (
    <header className="nav">
      <div className="wrap nav__bar">
        <a className="skip-link" href="#top">Pular para o conteúdo</a>
        <Link className="nav__logo" to="/" aria-label="Cangaço, página inicial">
          <img src="/img/logocangaco.svg" alt="" width="104" height="40" />
        </Link>
        <nav className="nav__links" aria-label="Principal">
          <div className="nav__item">
            <Link className="nav__link" to="/produtos">
              Produtos <svg className="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </Link>
            <div className="nav__menu">
              <div className="wrap grid">
                {CARTOES.map(c => (
                  <Link key={c.titulo} className="menu-card span-4" to="/produtos">
                    <div className="panel"><img className="frame__img" src={fotoCloudinary(c.foto, 640)} alt={c.alt} loading="lazy" /></div>
                    <span className="t-card">{c.titulo}</span>
                    <span className="t-small muted">{c.linha}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
          <div className="nav__item"><a className="nav__link" href={secao('atacado')}>Atacado</a></div>
          <div className="nav__item"><a className="nav__link" href={secao('sobre')}>Sobre</a></div>
          <div className="nav__item"><a className="nav__link" href={secao('perguntas')}>Perguntas</a></div>
        </nav>
        <div className="nav__actions">
          <button type="button" className="nav__link nav__carrinho" onClick={() => setAberto(true)}>
            Carrinho{count > 0 ? ` (${count})` : ''}
          </button>
          <Link className="btn btn--primary" to="/produtos">Fazer pedido</Link>
        </div>
        <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
      </div>
    </header>
  )
}
