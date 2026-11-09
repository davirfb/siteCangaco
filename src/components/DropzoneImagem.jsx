import { useRef, useState } from 'react'
import { enviarImagem, problemaNaImagem } from '../lib/cloudinary.js'

/**
 * Estado de uma imagem escolhida para envio: prévia, arquivo, progresso.
 * enviarSeEscolhida() manda para o Cloudinary (se houver arquivo novo) e devolve a URL.
 */
export function useUploadImagem(imagemAtual) {
  const [previa, setPrevia] = useState(imagemAtual || null)
  const [enviando, setEnviando] = useState(false)
  const [progresso, setProgresso] = useState(0)
  const [erro, setErro] = useState('')
  const arquivo = useRef(null)

  function escolher(novo) {
    if (!novo) return
    const problema = problemaNaImagem(novo)
    if (problema) { setErro(problema); return }
    setErro('')
    arquivo.current = novo
    const leitor = new FileReader()
    leitor.onload = e => setPrevia(e.target.result)
    leitor.readAsDataURL(novo)
  }

  async function enviarSeEscolhida(padrao) {
    if (!arquivo.current) return imagemAtual || padrao
    setEnviando(true)
    try {
      return await enviarImagem(arquivo.current, setProgresso)
    } finally {
      setEnviando(false)
    }
  }

  return { previa, escolher, enviando, progresso, erro, temArquivoNovo: () => !!arquivo.current, enviarSeEscolhida }
}

// Área "clique ou arraste uma imagem" com prévia e barra de progresso
export default function DropzoneImagem({ upload, icone = 'fa-cloud-upload-alt', alturaMinima = 110 }) {
  const [arrastando, setArrastando] = useState(false)
  const input = useRef(null)

  return (
    <>
      <div
        role="button" tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click() } }}
        onDragOver={e => { e.preventDefault(); setArrastando(true) }}
        onDragLeave={() => setArrastando(false)}
        onDrop={e => { e.preventDefault(); setArrastando(false); upload.escolher(e.dataTransfer.files[0]) }}
        className={`border-2 border-dashed rounded-xl cursor-pointer overflow-hidden transition-colors ${arrastando ? 'drag-over border-primary' : 'border-gray-300 hover:border-primary'}`}
        style={{ minHeight: alturaMinima }}
      >
        {upload.previa
          ? <img src={upload.previa} alt="Prévia" className="w-full max-h-56 object-cover" />
          : (
            <div className="flex flex-col items-center justify-center gap-1 py-8 text-gray-400">
              <i className={`fas ${icone} text-3xl`}></i>
              <p className="text-sm">Clique ou arraste uma imagem aqui</p>
              <span className="text-xs">JPG, PNG, WebP — comprimido automaticamente</span>
            </div>
          )
        }
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden"
             onChange={e => upload.escolher(e.target.files[0])} />
      {upload.erro && <p className="mt-1 text-xs text-red-600" role="alert">{upload.erro}</p>}
      {upload.enviando && (
        <div className="mt-2 flex items-center gap-3">
          <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
            <div className="progress-fill h-full" style={{ width: upload.progresso + '%' }} />
          </div>
          <span className="text-xs text-text-light">{upload.progresso}%</span>
        </div>
      )}
    </>
  )
}
