import { adminAuth } from './firebaseAdmin.js'
import { ehEmailAdmin } from '../../shared/admins.js'

export const MSG_MANUTENCAO = 'Sistema em manutenção. Tente novamente em alguns minutos.'

// Falhas de infraestrutura (cota do Firestore, indisponibilidade): mostradas como manutenção
export function emManutencao(err) {
  const msg = String(err?.message ?? '')
  return err?.code === 8 || err?.code === 14 || /RESOURCE_EXHAUSTED|Quota exceeded|UNAVAILABLE/i.test(msg)
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

// Confere o token do Firebase enviado em "Authorization: Bearer <idToken>" e se o e-mail é admin.
export async function exigirAdmin(req) {
  const header = req.headers.authorization || ''
  const idToken = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!idToken) throw new HttpError(401, 'Login necessário.')

  let usuario
  try { usuario = await adminAuth.verifyIdToken(idToken) }
  catch { throw new HttpError(401, 'Sessão inválida. Entre novamente.') }

  if (!ehEmailAdmin(usuario.email)) {
    throw new HttpError(403, 'Acesso restrito aos administradores.')
  }
  // Sem esta conferência, alguém poderia criar uma conta com o e-mail de um admin (sem ter acesso a ele)
  if (usuario.email_verified !== true) {
    throw new HttpError(403, 'Confirme seu e-mail pelo link que enviamos e entre de novo.')
  }
  return usuario
}

// Envolve um handler: trata métodos permitidos e erros de forma padronizada.
export function rota(metodos, handler) {
  return async (req, res) => {
    if (!metodos.includes(req.method)) {
      res.setHeader('Allow', metodos.join(', '))
      return res.status(405).json({ erro: 'Método não permitido.' })
    }
    try {
      await handler(req, res)
    } catch (err) {
      if (emManutencao(err)) {
        console.error(err)
        return res.status(503).json({ erro: MSG_MANUTENCAO, manutencao: true })
      }
      // Só erros criados por nós (HttpError) têm mensagem pensada para o usuário.
      // Qualquer outro (bug, SDK, Firestore) fica no log e o usuário vê uma mensagem genérica.
      const nosso = err instanceof HttpError
      const status = nosso ? err.status : 500
      if (status >= 500) console.error(err)
      res.status(status).json({
        // Dados extras que a tela precisa para decidir (só de erros nossos); vêm antes para nunca trocar a mensagem
        ...(nosso && err.extras),
        erro: nosso ? err.message : 'Erro interno. Tente novamente; se continuar, avise o suporte.',
        ...(err.excluido && { excluido: true }),
        ...(err.emAndamento && { emAndamento: true }),
        ...(err.incerto && { incerto: true }),
      })
    }
  }
}
