import { Component } from 'react'

// Se alguma tela quebrar, mostra um aviso com "Recarregar" em vez da tela branca.
// "Limpar dados deste site" apaga o carrinho e o cache local (causa comum de quebra).
export default class ErroInesperado extends Component {
  state = { erro: null }

  static getDerivedStateFromError(erro) {
    return { erro }
  }

  componentDidCatch(erro, info) {
    console.error('Erro na tela', erro, info?.componentStack)
  }

  limparERecarregar = () => {
    try {
      Object.keys(localStorage)
        .filter(k => k === 'cangaco_carrinho' || k.startsWith('cache:'))
        .forEach(k => localStorage.removeItem(k))
    } catch { /* armazenamento bloqueado: só recarrega */ }
    window.location.reload()
  }

  render() {
    if (!this.state.erro) return this.props.children
    return (
      <div role="alert" className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center bg-gray-50 text-text-dark">
        <i className="fas fa-exclamation-triangle text-4xl text-primary"></i>
        <p className="text-lg font-bold">Algo deu errado ao mostrar esta página.</p>
        <p className="text-sm text-gray-500 max-w-sm">Recarregue a página. Se continuar, limpe os dados guardados deste site neste aparelho.</p>
        <div className="flex flex-col sm:flex-row gap-3">
          <button onClick={() => window.location.reload()}
                  className="px-5 py-2.5 bg-primary text-white rounded-lg font-semibold cursor-pointer border-none">
            Recarregar
          </button>
          <button onClick={this.limparERecarregar}
                  className="px-5 py-2.5 bg-white border-2 border-gray-300 rounded-lg font-semibold cursor-pointer">
            Limpar dados deste site
          </button>
        </div>
      </div>
    )
  }
}
