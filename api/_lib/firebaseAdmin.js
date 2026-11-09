import { initializeApp, getApps, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

// Credencial vem da variável de ambiente FIREBASE_SERVICE_ACCOUNT (JSON da conta de serviço).
// A conexão só é feita no primeiro uso: importar este arquivo (em testes, por exemplo)
// não exige a variável, e a falta dela vira um erro claro em vez de "Unexpected token".
function iniciar() {
  if (!getApps().length) {
    const bruto = process.env.FIREBASE_SERVICE_ACCOUNT
    if (!bruto) throw new Error('FIREBASE_SERVICE_ACCOUNT não configurado na Vercel.')
    let credencial
    try { credencial = JSON.parse(bruto) }
    catch { throw new Error('FIREBASE_SERVICE_ACCOUNT não é um JSON válido.') }
    initializeApp({ credential: cert(credencial) })
  }
}

// Mantém o uso de sempre (adminDb.collection(...), adminAuth.verifyIdToken(...)),
// mas só conecta quando algum método é chamado
function preguicoso(obter) {
  let instancia = null
  return new Proxy({}, {
    get(_, prop) {
      if (!instancia) { iniciar(); instancia = obter() }
      const valor = instancia[prop]
      return typeof valor === 'function' ? valor.bind(instancia) : valor
    },
  })
}

export const adminAuth = preguicoso(getAuth)
export const adminDb   = preguicoso(getFirestore)
