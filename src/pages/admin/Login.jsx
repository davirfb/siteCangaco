import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { auth } from '../../lib/firebase.js'
import { signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, sendEmailVerification, signOut } from 'firebase/auth'
import { ehEmailAdmin } from '../../../shared/admins.js'

// Só entra quem está na lista de admins e com e-mail confirmado.
// Devolve a mensagem de erro (e sai da conta) ou null se pode entrar.
async function conferirAdmin(user) {
  if (!ehEmailAdmin(user.email)) {
    await signOut(auth)
    return 'Esta conta não tem acesso ao painel.'
  }
  if (!user.emailVerified) {
    let enviado = true
    try { await sendEmailVerification(user) } catch { enviado = false }
    await signOut(auth)
    return enviado
      ? `Confirme seu e-mail: enviamos um link para ${user.email}. Depois de clicar nele, entre de novo.`
      : `Confirme seu e-mail pelo link que já enviamos para ${user.email} (veja também o spam). Muitos pedidos seguidos: aguarde alguns minutos para pedir outro.`
  }
  return null
}

// Motivo de ter sido mandado de volta para o login (vem do painel em ?motivo=)
const MOTIVO_SAIDA = {
  'sem-acesso': 'Esta conta não tem acesso ao painel.',
  'confirmar-email': 'Confirme seu e-mail pelo link que enviamos e entre de novo.',
}

const ERROS = {
  'auth/user-not-found':         'E-mail não cadastrado.',
  'auth/wrong-password':         'Senha incorreta.',
  'auth/invalid-credential':     'E-mail ou senha incorretos.',
  'auth/invalid-email':          'E-mail inválido.',
  'auth/too-many-requests':      'Muitas tentativas. Aguarde e tente novamente.',
  'auth/network-request-failed': 'Sem conexão. Verifique sua internet.',
}

export default function AdminLogin() {
  const [email, setEmail]     = useState('')
  const [senha, setSenha]     = useState('')
  const [erro, setErro]       = useState(() => {
    const motivo = new URLSearchParams(window.location.search).get('motivo')
    return Object.hasOwn(MOTIVO_SAIDA, motivo ?? '') ? MOTIVO_SAIDA[motivo] : ''
  })
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, user => {
      if (user && ehEmailAdmin(user.email) && user.emailVerified) navigate('/admin/dashboard', { replace: true })
    })
    return unsub
  }, [navigate])

  async function handleSubmit(e) {
    e.preventDefault()
    setErro('')
    setLoading(true)
    try {
      const { user } = await signInWithEmailAndPassword(auth, email.trim(), senha)
      const recusa = await conferirAdmin(user)
      if (recusa) { setErro(recusa); return }
      navigate('/admin/dashboard', { replace: true })
    } catch (err) {
      setErro(ERROS[err.code] || 'Erro ao fazer login. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  async function handleGoogleLogin() {
    setErro('')
    setLoading(true)
    try {
      const provider = new GoogleAuthProvider()
      const { user } = await signInWithPopup(auth, provider)
      const recusa = await conferirAdmin(user)
      if (recusa) { setErro(recusa); return }
      navigate('/admin/dashboard', { replace: true })
    } catch (err) {
      if (err.code === 'auth/popup-closed-by-user') setErro('Login cancelado.')
      else if (err.code === 'auth/popup-blocked') setErro('Pop-up foi bloqueado. Verifique as configurações do navegador.')
      else setErro('Erro ao fazer login com Google. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  const inputClass = 'w-full pl-10 pr-4 py-3 border-2 border-gray-200 rounded-lg text-base focus:outline-none focus:border-primary transition-colors'

  return (
    <div className="min-h-screen bg-cream flex items-center justify-center px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-10">

        {/* Logo */}
        <div className="text-center mb-8">
          <img src="/img/logocangaco.svg" alt="Cangaço" className="w-36 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-primary">Painel Administrativo</h1>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div>
            <label className="block mb-1.5 font-semibold text-text-dark">E-mail</label>
            <div className="relative">
              <i className="fas fa-envelope absolute left-3 top-1/2 -translate-y-1/2 text-text-light"></i>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                     placeholder="seu@email.com" required autoComplete="email"
                     className={inputClass} />
            </div>
          </div>

          <div>
            <label className="block mb-1.5 font-semibold text-text-dark">Senha</label>
            <div className="relative">
              <i className="fas fa-lock absolute left-3 top-1/2 -translate-y-1/2 text-text-light"></i>
              <input type="password" value={senha} onChange={e => setSenha(e.target.value)}
                     placeholder="••••••••" required autoComplete="current-password"
                     className={inputClass} />
            </div>
          </div>

          {erro && (
            <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-3 text-sm" role="alert">
              {erro}
            </div>
          )}

          <button type="submit" disabled={loading}
                  className="bg-primary text-white py-3 rounded-lg font-semibold text-base hover:bg-dark-brown transition-colors disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2 mt-1">
            {loading ? <><i className="fas fa-spinner fa-spin"></i> Entrando...</> : 'Entrar'}
          </button>
        </form>

        <div className="flex items-center gap-3 my-6">
          <div className="flex-1 h-px bg-gray-300"></div>
          <span className="text-gray-500 text-sm font-medium">ou</span>
          <div className="flex-1 h-px bg-gray-300"></div>
        </div>

        <button onClick={handleGoogleLogin} disabled={loading}
                className="w-full bg-white border-2 border-gray-200 text-gray-700 py-3 rounded-lg font-semibold text-base hover:border-primary hover:bg-gray-50 transition-colors disabled:opacity-60 cursor-pointer flex items-center justify-center gap-3">
          <i className="fab fa-google text-xl"></i>
          Entrar com Google
        </button>

        <div className="text-center mt-6">
          <Link to="/" className="text-text-light text-sm hover:text-primary transition-colors">
            <i className="fas fa-arrow-left mr-1"></i> Voltar ao site
          </Link>
        </div>
      </div>
    </div>
  )
}
