import { useState } from 'react'
import { gerarCatalogoPDF } from '../../utils/gerarPDF.js'
import { brl } from '../../../shared/formato.js'
import { visivelNoSite } from '../../../shared/regras.js'

// Telas "Catálogo" e "Site" do painel. Os dados e as janelas de edição ficam no Dashboard.

const badgeGold  = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-800'
const badgeGreen = 'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-800'
const badgeRed   = 'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700'
const badgeBlue  = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-700'

// A lista de produtos não carregou (sem internet, servidor fora): diferente de "catálogo vazio"
export function ErroCarga({ recarregar }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center py-16 text-gray-500 gap-3 text-center">
      <i className="fas fa-wifi text-4xl text-gray-300"></i>
      <p>Não foi possível carregar os produtos. Verifique a internet.</p>
      <button onClick={recarregar}
              className="bg-primary text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-dark-brown transition-colors cursor-pointer border-none">
        Tentar de novo
      </button>
    </div>
  )
}

export function SecaoCatalogo({ produtos, carregando, erroCarga, recarregar, setModalProduto, setModalConfirmar }) {
  const [gerandoPDF, setGerandoPDF] = useState(false)
  return (
    <>
      <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
        <h2 className="text-xl font-bold text-text-dark">Catálogo</h2>
        <div className="flex gap-2">
          <button
            onClick={async () => {
              setGerandoPDF(true)
              try { await gerarCatalogoPDF(produtos.filter(p => p.ativo !== false)) }
              finally { setGerandoPDF(false) }
            }}
            disabled={gerandoPDF || produtos.length === 0}
            className="flex items-center gap-2 bg-white border-2 border-primary text-primary px-3 py-2 rounded-lg font-semibold text-sm hover:bg-primary hover:text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <i className={`fas ${gerandoPDF ? 'fa-spinner fa-spin' : 'fa-file-pdf'}`}></i>
            <span className="hidden sm:inline">{gerandoPDF ? 'Gerando…' : 'Catálogo PDF'}</span>
          </button>
          <button onClick={() => setModalProduto('novo')}
                  className="flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-lg font-semibold text-sm hover:bg-dark-brown transition-colors cursor-pointer border-none">
            <i className="fas fa-plus"></i>
            <span className="hidden sm:inline">Novo Produto</span>
            <span className="sm:hidden">Novo</span>
          </button>
        </div>
      </div>

      {carregando && (
        <div className="flex flex-col items-center justify-center py-20 text-primary gap-3">
          <i className="fas fa-spinner fa-spin text-4xl"></i>
          <p>Carregando produtos...</p>
        </div>
      )}

      {!carregando && erroCarga && produtos.length === 0 && <ErroCarga recarregar={recarregar} />}

      {!carregando && !erroCarga && produtos.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-gray-400 gap-4">
          <i className="fas fa-box-open text-5xl"></i>
          <p>Nenhum produto cadastrado.</p>
          <button onClick={() => setModalProduto('novo')}
                  className="bg-primary text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-dark-brown transition-colors cursor-pointer border-none">
            Adicionar primeiro produto
          </button>
        </div>
      )}

      {!carregando && produtos.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {produtos.map(p => {
            const img      = p.imagem || '/img/logocacto.svg'
            return (
              <div key={p.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col">
                <div className="relative h-36 bg-gray-50 shrink-0">
                  <img src={img} alt={p.nome}
                       className="w-full h-full object-cover"
                       onError={e => { e.target.src = '/img/logocacto.svg' }} />
                  <div className="absolute top-2 left-2 flex gap-1 flex-wrap">
                    {p.destaque && <span className={badgeGold}><i className="fas fa-star text-[10px]"></i>Destaque</span>}
                    {p.ativo !== false
                      ? <span className={badgeGreen}>Ativo</span>
                      : <span className={badgeRed}>Inativo</span>}
                    {visivelNoSite(p) && <span className={badgeBlue}><i className="fas fa-globe text-[10px]"></i>No site</span>}
                    {p.blingProdutoId
                      ? <span className={badgeGreen}><i className="fas fa-link text-[10px] mr-1"></i>Bling</span>
                      : <span className={badgeRed}><i className="fas fa-unlink text-[10px] mr-1"></i>Sem Bling</span>}
                  </div>
                </div>
                <div className="p-4 flex flex-col gap-3 flex-1">
                  <div>
                    <p className="font-bold text-text-dark text-sm leading-snug">{p.nome}</p>
                    {p.descricao && (
                      <p className="text-xs text-gray-400 mt-1 line-clamp-2">{p.descricao}</p>
                    )}
                  </div>
                  <div className="flex gap-4 flex-wrap">
                    <div>
                      <p className="text-[10px] text-gray-400 font-medium uppercase tracking-wide">Varejo</p>
                      <p className="text-primary font-bold text-sm">{brl(p.preco)}</p>
                    </div>
                    {p.precoAtacado != null && (
                      <div>
                        <p className="text-[10px] text-gray-400 font-medium uppercase tracking-wide">Atacado (ADM)</p>
                        <p className="text-green-700 font-bold text-sm">{brl(p.precoAtacado)}</p>
                      </div>
                    )}
                    {p.qtdFardo > 1 && (
                      <div>
                        <p className="text-[10px] text-gray-400 font-medium uppercase tracking-wide">Fardo</p>
                        <p className="text-text-dark font-bold text-sm">{p.qtdFardo} un</p>
                      </div>
                    )}
                  </div>
                  {p.atacado?.length > 0 && (
                    <p className="text-xs text-gray-400">
                      {p.atacado.length} faixa{p.atacado.length > 1 ? 's' : ''} de atacado no site
                    </p>
                  )}
                  <div className="flex gap-2 mt-auto pt-3 border-t border-gray-50">
                    <button onClick={() => setModalProduto(p.id)}
                            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-blue-50 text-blue-600 hover:bg-blue-100 text-sm font-semibold transition-colors cursor-pointer border-none">
                      <i className="fas fa-edit"></i> Editar
                    </button>
                    <button onClick={() => setModalConfirmar({ id: p.id, titulo: p.nome, colecao: 'produtos' })}
                            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-50 text-red-500 hover:bg-red-100 text-sm font-semibold transition-colors cursor-pointer border-none">
                      <i className="fas fa-trash"></i> Excluir
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

export function SecaoSite({ produtos, carregando, erroCarga, recarregar, slides, toggleNoSite, setModalProdSite, setModalSlide, setModalConfirmar }) {
  return (
    <>
      <div className="mb-5">
        <h2 className="text-xl font-bold text-text-dark">Site</h2>
        <p className="text-sm text-gray-400 mt-0.5">Configurações do site público</p>
      </div>

      {/* Produtos no site */}
      <div className="mb-4">
        <h3 className="text-lg font-bold text-text-dark">Produtos no Site</h3>
        <p className="text-sm text-gray-400 mt-0.5">
          Escolha quais produtos do Catálogo aparecem no site ({produtos.filter(visivelNoSite).length} de {produtos.length})
        </p>
      </div>

      {!carregando && erroCarga && produtos.length === 0 && <ErroCarga recarregar={recarregar} />}

      {!carregando && !erroCarga && produtos.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-gray-400 gap-3">
          <i className="fas fa-box-open text-4xl"></i>
          <p>Cadastre produtos no Catálogo primeiro.</p>
        </div>
      )}

      {produtos.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 divide-y divide-gray-100 mb-10">
          {produtos.map(p => {
            const inativo  = p.ativo === false
            const noSite   = visivelNoSite(p)
                            return (
              <div key={p.id} className={`flex items-center gap-3 p-3 sm:p-4 ${inativo ? 'opacity-50' : ''}`}>
                <img src={p.imagem || '/img/logocacto.svg'} alt={p.nome}
                     className="w-14 h-14 rounded-lg object-cover shrink-0"
                     onError={e => { e.target.src = '/img/logocacto.svg' }} />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-text-dark text-sm truncate">{p.nome}</p>
                  <p className="text-primary font-bold text-sm">{brl(p.preco)}</p>
                  <p className="text-xs text-gray-400">
                    {inativo
                      ? 'Inativo no Catálogo'
                      : p.atacado?.length > 0
                        ? `${p.atacado.length} faixa${p.atacado.length > 1 ? 's' : ''} de atacado`
                        : 'Sem faixas de atacado'}
                  </p>
                </div>
                <button onClick={() => setModalProdSite(p.id)} disabled={inativo}
                        title="Editar preço e faixas"
                        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 text-xs font-semibold transition-colors cursor-pointer border-none disabled:cursor-not-allowed">
                  <i className="fas fa-edit"></i>
                  <span className="hidden sm:inline">Preço e faixas</span>
                </button>
                <label className={`flex items-center gap-2 select-none ${inativo ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                       title={inativo ? 'Ative o produto no Catálogo para exibir no site' : ''}>
                  <input type="checkbox" checked={noSite} disabled={inativo}
                         onChange={() => toggleNoSite(p)} className="sr-only" />
                  <span className="toggle-switch"></span>
                  <span className="text-xs text-text-dark hidden sm:inline w-14">{noSite ? 'No site' : 'Oculto'}</span>
                </label>
              </div>
            )
          })}
        </div>
      )}

      {/* Slider */}
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h3 className="text-lg font-bold text-text-dark">Slider</h3>
          <p className="text-sm text-gray-400 mt-0.5">Imagens exibidas na seção "Sobre Nós" da página inicial</p>
        </div>
        <button onClick={() => setModalSlide('novo')}
                className="flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-lg font-semibold text-sm hover:bg-dark-brown transition-colors cursor-pointer border-none">
          <i className="fas fa-plus"></i> Nova Imagem
        </button>
      </div>

      {slides.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-gray-400 gap-4">
          <i className="fas fa-images text-5xl"></i>
          <p>Nenhuma imagem no slider.</p>
          <button onClick={() => setModalSlide('novo')}
                  className="bg-primary text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-dark-brown transition-colors cursor-pointer border-none">
            Adicionar primeira imagem
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {slides.map(s => (
            <div key={s.id} className="bg-white rounded-2xl shadow overflow-hidden">
              <div className="relative">
                <img src={s.imagem} alt={s.titulo || 'Slide'}
                     className="w-full h-44 object-cover"
                     onError={e => { e.target.src = '/img/logocacto.svg' }} />
                <div className="absolute top-2 right-2">
                  {s.ativo !== false
                    ? <span className={badgeGreen + ' shadow'}>Ativo</span>
                    : <span className={badgeRed   + ' shadow'}>Inativo</span>}
                </div>
              </div>
              <div className="p-4">
                <p className="text-text-dark font-semibold text-sm truncate mb-0.5">
                  {s.titulo || <span className="text-gray-400 italic">Sem título</span>}
                </p>
                <p className="text-xs text-gray-400 mb-3">Ordem: {s.ordem ?? 0}</p>
                <div className="flex gap-2">
                  <button onClick={() => setModalSlide(s.id)}
                          className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 text-sm font-semibold transition-colors cursor-pointer border-none">
                    <i className="fas fa-edit text-xs"></i> Editar
                  </button>
                  <button onClick={() => setModalConfirmar({ id: s.id, titulo: s.titulo || 'esta imagem', colecao: 'slider' })}
                          className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 text-sm font-semibold transition-colors cursor-pointer border-none">
                    <i className="fas fa-trash text-xs"></i> Excluir
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
