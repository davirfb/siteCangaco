// Envio de imagens do catálogo e do slider para o Cloudinary (upload sem assinatura, por preset).
// Nome da conta e preset vêm das variáveis VITE_*; os valores abaixo são os atuais da Cangaço.
const CLOUD  = import.meta.env.VITE_CLOUDINARY_CLOUD  || 'dykq5hssj'
const PRESET = import.meta.env.VITE_CLOUDINARY_PRESET || 'cangaco_produtos'

const LADO_MAXIMO_PX = 1920
const QUALIDADE_JPEG = 0.82
const TAMANHO_MAXIMO = 15 * 1024 * 1024 // 15 MB antes de comprimir

// Reduz a imagem para no máximo 1920 px no maior lado e converte para JPEG
function comprimirImagem(arquivo) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(arquivo)
    img.onload = () => {
      URL.revokeObjectURL(url)
      let { width, height } = img
      if (width > LADO_MAXIMO_PX || height > LADO_MAXIMO_PX) {
        if (width >= height) { height = Math.round(height * LADO_MAXIMO_PX / width); width = LADO_MAXIMO_PX }
        else                 { width  = Math.round(width  * LADO_MAXIMO_PX / height); height = LADO_MAXIMO_PX }
      }
      const canvas = document.createElement('canvas')
      canvas.width = width; canvas.height = height
      canvas.getContext('2d').drawImage(img, 0, 0, width, height)
      canvas.toBlob(blob => {
        if (!blob) { reject(new Error('Não foi possível processar a imagem.')); return }
        resolve(new File([blob], arquivo.name, { type: 'image/jpeg' }))
      }, 'image/jpeg', QUALIDADE_JPEG)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Arquivo de imagem inválido ou corrompido.'))
    }
    img.src = url
  })
}

// Confere o arquivo escolhido. Devolve a mensagem de erro ou ''.
export function problemaNaImagem(arquivo) {
  if (!arquivo) return 'Nenhum arquivo escolhido.'
  if (!arquivo.type?.startsWith('image/')) return 'Escolha um arquivo de imagem (JPG, PNG ou WebP).'
  if (arquivo.size > TAMANHO_MAXIMO) return 'Imagem grande demais (máximo 15 MB).'
  return ''
}

export async function enviarImagem(arquivo, aoProgredir = () => {}) {
  const problema = problemaNaImagem(arquivo)
  if (problema) throw new Error(problema)
  const comprimida = await comprimirImagem(arquivo)
  const fd = new FormData()
  fd.append('file', comprimida)
  fd.append('upload_preset', PRESET)
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`)
    xhr.upload.onprogress = e => {
      if (e.lengthComputable) aoProgredir(Math.round(e.loaded / e.total * 100))
    }
    xhr.onload = () => {
      if (xhr.status !== 200) { reject(new Error(`Erro no envio da imagem (HTTP ${xhr.status}).`)); return }
      try { resolve(JSON.parse(xhr.responseText).secure_url) }
      catch { reject(new Error('Resposta inválida do Cloudinary.')) }
    }
    xhr.onerror = () => reject(new Error('Falha na conexão com o Cloudinary. Verifique a internet.'))
    xhr.send(fd)
  })
}
