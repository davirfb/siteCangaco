import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { obterCatalogo } from '../lib/catalogo.js'
import { useCart } from '../components/context/CartContext.jsx'
import { brl } from '../../shared/formato.js'
import { WHATSAPP_SITE, linkWhatsApp } from '../lib/contato.js'
import NavKit from '../kit/NavKit.jsx'
import FooterKit from '../kit/FooterKit.jsx'
import { fotoCloudinary } from '../kit/fotos.js'
import { SEM_FOTO } from '../kit/TileProduto.jsx'

// /api/catalogo manda a data em milissegundos
const dataPreco = ms => (Number.isFinite(Number(ms)) && Number(ms) > 0 ? new Date(Number(ms)).toLocaleDateString('pt-BR') : null)

export default function ProdutoDetalhe() {
  const { id } = useParams()
  const { adicionar } = useCart()

  const [produto,    setProduto]    = useState(null)
  const [loading,    setLoading]    = useState(true)
  const [quantidade, setQtd]        = useState(1)
  const [adicionado, setAdicionado] = useState(false)
  const [erro,       setErro]       = useState('')

  useEffect(() => {
    setLoading(true); setErro(''); setProduto(null); setQtd(1)
    obterCatalogo()
      .then(({ produtos }) => {
        // O catálogo só traz produtos visíveis no site
        const p = produtos.find(x => x.id === id)
        if (p) setProduto(p)
        else setErro('Este produto não está mais disponível no site.')
      })
      .catch(() => setErro('Não foi possível carregar o produto agora. Verifique a internet e tente de novo em instantes.'))
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    if (!adicionado) return
    const t = setTimeout(() => setAdicionado(false), 2000)
    return () => clearTimeout(t)
  }, [adicionado])

  function handleAdicionar() {
    adicionar(produto, quantidade)
    setAdicionado(true)
  }

  const temFoto = produto?.imagem && produto.imagem !== SEM_FOTO
  const atualizado = dataPreco(produto?.precoAtualizadoEm)
  const linkAtacado = produto && linkWhatsApp(WHATSAPP_SITE, `Olá! Gostaria de saber mais sobre os preços de atacado de ${produto.nome}.`)

  return (
    <>
      <NavKit />
      <main id="top">
        <section className="section secao-livre" aria-labelledby="produto-h">
          <div className="wrap">
            <nav className="trilha t-small" aria-label="Você está em">
              <Link to="/">Início</Link>
              <span aria-hidden="true">/</span>
              <Link to="/produtos">Produtos</Link>
            </nav>

            {loading && <p className="muted" role="status">Carregando o produto…</p>}

            {!loading && (erro || !produto) && (
              <div className="stack-5" role="alert">
                <h1 id="produto-h" className="t-h2">Produto não encontrado</h1>
                <p className="t-lead">{erro || 'Este produto não está mais disponível no site.'}</p>
                <p><Link className="link" to="/produtos">Ver todos os produtos</Link></p>
              </div>
            )}

            {!loading && produto && (
              <div className="grid grid--top">
                <div className="span-5 stack-5">
                  <h1 id="produto-h" className="t-h2">{produto.nome}</h1>
                  {produto.descricao && <p className="t-lead">{produto.descricao}</p>}
                  <div>
                    <p className="detalhe__preco">{brl(produto.preco)} <span className="t-small muted">a unidade</span></p>
                    {atualizado && <p className="t-small muted">Preço atualizado em {atualizado}</p>}
                  </div>

                  <div className="qtd">
                    <span className="t-label" id="qtd-rotulo">Quantidade</span>
                    <div className="qtd__controle" role="group" aria-labelledby="qtd-rotulo">
                      <button type="button" className="btn btn--secondary qtd__botao" aria-label="Diminuir a quantidade" onClick={() => setQtd(q => Math.max(1, q - 1))}>−</button>
                      <output className="qtd__valor" aria-live="polite">{quantidade}</output>
                      <button type="button" className="btn btn--secondary qtd__botao" aria-label="Aumentar a quantidade" onClick={() => setQtd(q => Math.min(q + 1, 9999))}>+</button>
                    </div>
                  </div>

                  <div className="btn-row">
                    <button type="button" className="btn btn--primary" onClick={handleAdicionar}>
                      {adicionado ? 'Adicionado ao carrinho' : 'Adicionar ao carrinho'}
                    </button>
                  </div>

                  {produto.atacado?.length > 0 && (
                    <div className="stack-4">
                      <h2 className="t-card">Preços de atacado</h2>
                      <ul className="rows">
                        {produto.atacado.map((tier, i) => (
                          <li key={i}>
                            <span className="rows__name">A partir de {tier.qtdMinima} unidades</span>
                            <p className="t-small muted">Mínimo de {brl(tier.preco * tier.qtdMinima)}</p>
                            <span className="rows__value">{brl(tier.preco)} a unidade</span>
                            <button type="button" className="link rows__acao"
                                    onClick={() => adicionar(
                                      { ...produto, id: `${produto.id}_atacado_${i}`, nome: `${produto.nome} (Atacado)`, preco: tier.preco, qtdMinima: tier.qtdMinima },
                                      tier.qtdMinima,
                                    )}>
                              Adicionar {tier.qtdMinima} unidades
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <p><a className="link" href={linkAtacado} target="_blank" rel="noopener noreferrer">Consultar atacado no WhatsApp</a></p>
                </div>

                <figure className="frame frame--photo detalhe__foto span-6 start-7">
                  <img className="frame__img" src={temFoto ? fotoCloudinary(produto.imagem, 1200) : SEM_FOTO} alt={produto.nome} data-source="client" data-subject={produto.nome} />
                </figure>
              </div>
            )}
          </div>
        </section>
      </main>
      <FooterKit />
    </>
  )
}
