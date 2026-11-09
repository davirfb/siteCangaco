// Contatos da Cangaço usados em vários lugares do site e do painel.

// WhatsApp que aparece no site público (botões, carrinho, contato)
export const WHATSAPP_SITE = '5561993779722'
// WhatsApp que recebe os pedidos montados no painel ("Enviar no WhatsApp")
export const WHATSAPP_PEDIDOS = '5561984274420'

// Link do WhatsApp com mensagem pronta. Sem número, o WhatsApp pede o contato.
export function linkWhatsApp(numero, texto) {
  const destino = String(numero ?? '').replace(/\D/g, '')
  return `https://wa.me/${destino}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`
}

// Botão "Fale conosco no WhatsApp" do site
export const LINK_WHATSAPP_SITE = linkWhatsApp(WHATSAPP_SITE, 'Olá! Gostaria de saber mais sobre seus produtos.')
