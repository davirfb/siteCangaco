// Fotos do Cloudinary no tamanho certo: largura máxima e qualidade automática
export function fotoCloudinary(url, largura, extra = '') {
  if (typeof url !== 'string' || !url.includes('/upload/')) return url
  return url.replace('/upload/', `/upload/w_${largura},c_limit,q_auto,f_auto${extra ? ',' + extra : ''}/`)
}
