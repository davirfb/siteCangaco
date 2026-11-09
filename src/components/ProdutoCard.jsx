import { Link } from 'react-router-dom'
import { useScrollAnim } from '../hooks/useScrollAnim.js'
import { brl } from '../../shared/formato.js'

const IMAGEM_PADRAO = '/img/logocacto.svg'

/**
 * Cartão de produto do site público.
 * - variante "destaque" (Home): cartão com botão "Ver Detalhes"
 * - variante "loja" (Produtos): o cartão inteiro é o link, com "Comprar"
 */
export default function ProdutoCard({ p, variante = 'loja' }) {
  const ref = useScrollAnim()
  const loja = variante === 'loja'

  const conteudo = (
    <>
      <div className={loja ? 'overflow-hidden h-80' : ''}>
        <img
          src={p.imagem || IMAGEM_PADRAO}
          alt={p.nome}
          className={loja ? 'w-full h-full object-cover hover:scale-105 transition-transform duration-500' : 'w-full h-60 object-cover'}
          onError={e => { e.target.src = IMAGEM_PADRAO }}
        />
      </div>
      <div className="p-6">
        <h3 className="text-primary font-semibold text-xl mb-2">{p.nome}</h3>
        <p className="text-text-light text-sm mb-3 line-clamp-2">{p.descricao}</p>
        <p className="text-primary font-bold text-2xl mb-4">{brl(p.preco)}</p>
        {loja ? (
          <span className="inline-block border-2 border-primary text-primary px-6 py-2 rounded-full font-semibold text-sm hover:bg-primary hover:text-white transition-all">
            Comprar
          </span>
        ) : (
          <Link to={`/produtos/${p.id}`}
                className="inline-block border-2 border-primary text-primary px-6 py-2 rounded-full font-semibold text-sm hover:bg-primary hover:text-white transition-all">
            Ver Detalhes
          </Link>
        )}
      </div>
    </>
  )

  return loja ? (
    <Link to={`/produtos/${p.id}`} ref={ref}
          className="bg-white rounded-2xl overflow-hidden shadow-md hover:shadow-2xl hover:scale-[1.02] transition-all duration-300 cursor-pointer block">
      {conteudo}
    </Link>
  ) : (
    <div ref={ref} className="bg-white rounded-2xl overflow-hidden shadow-md hover:-translate-y-2 hover:shadow-xl transition-all duration-300">
      {conteudo}
    </div>
  )
}
