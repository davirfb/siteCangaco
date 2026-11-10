import { Link } from 'react-router-dom'
import { brl } from '../../shared/formato.js'
import { fotoCloudinary } from './fotos.js'

export const SEM_FOTO = '/img/logocacto.svg'

// Cartão de produto do site público (.tile do kit): a foto, o nome e o preço; o cartão inteiro é o link
export default function TileProduto({ p, classe = 'span-3' }) {
  const temFoto = p.imagem && p.imagem !== SEM_FOTO
  return (
    <Link className={`tile tile--portrait ${classe}`} to={`/produtos/${p.id}`}>
      <div className={`tile__media${temFoto ? '' : ' tile__media--logo'}`}>
        <img src={temFoto ? fotoCloudinary(p.imagem, 640) : SEM_FOTO} alt={p.nome} loading="lazy" data-source="client" data-subject={p.nome} />
      </div>
      <div className="tile__head">
        <h3>{p.nome}</h3>
        <span className="tile__price">{brl(p.preco)}</span>
      </div>
    </Link>
  )
}
