// Confirmação forte para repetir uma ação no Bling cujo envio anterior ficou incerto.
// Um "OK" é fácil demais de apertar sem ler (Enter): aqui é preciso digitar a palavra.
export function confirmarRepeticao(mensagem, oQue, palavra = 'CRIAR') {
  const resposta = window.prompt(
    `${mensagem}\n\nAbra o Bling e confira. Se ${oQue} NÃO estiver lá, digite ${palavra} para enviar de novo.\n(Se estiver, cancele: enviar de novo duplica.)`,
  )
  const digitado = String(resposta ?? '').trim().toUpperCase()
  if (digitado && digitado !== palavra) window.alert(`Você digitou "${digitado}", não ${palavra}. Nada foi enviado.`)
  return digitado === palavra
}
