import { useState } from 'react'
import emailjs from '@emailjs/browser'
import { LINK_WHATSAPP_SITE } from '../lib/contato.js'
import NavKit from '../kit/NavKit.jsx'
import FooterKit from '../kit/FooterKit.jsx'

const EMAILJS_SERVICE  = 'empresacangaco@gmail.com'
const EMAILJS_TEMPLATE = 'template_r9hcfeg'
const EMAILJS_KEY      = 'bqtTkQKAXWbwIMpZI'

const VAZIO = { nome: '', email: '', assunto: '', mensagem: '' }
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Erros conferidos no envio, cada um embaixo do seu campo
function conferir(form) {
  const erros = {}
  if (!form.nome.trim()) erros.nome = 'Escreva o seu nome.'
  if (!EMAIL_OK.test(form.email)) erros.email = 'Escreva um e-mail com @, como nome@exemplo.com.br.'
  if (!form.assunto.trim()) erros.assunto = 'Escreva o assunto da mensagem.'
  if (!form.mensagem.trim()) erros.mensagem = 'Escreva a mensagem.'
  return erros
}

export default function Contato() {
  const [form, setForm]     = useState(VAZIO)
  const [erros, setErros]   = useState({})
  const [status, setStatus] = useState(null) // null | 'sending' | 'ok' | 'error'

  function handleChange(e) {
    setForm(f => ({ ...f, [e.target.name]: e.target.value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const encontrados = conferir(form)
    setErros(encontrados)
    if (Object.keys(encontrados).length) {
      document.getElementById(`c-${Object.keys(encontrados)[0]}`)?.focus()
      return
    }
    setStatus('sending')
    try {
      await emailjs.send(
        EMAILJS_SERVICE,
        EMAILJS_TEMPLATE,
        { from_name: form.nome, from_email: form.email, subject: form.assunto, message: form.mensagem },
        EMAILJS_KEY,
      )
      setStatus('ok')
      setForm(VAZIO)
    } catch (err) {
      console.error(err)
      setStatus('error') // o que foi digitado continua no formulário
    }
  }

  const campo = (nome, rotulo, props = {}) => (
    <div className={`field${props.textarea || props.full ? ' field--full' : ''}`}>
      <label htmlFor={`c-${nome}`}>{rotulo}</label>
      {props.textarea
        ? <textarea id={`c-${nome}`} name={nome} rows={5} value={form[nome]} onChange={handleChange}
                    aria-invalid={erros[nome] ? 'true' : undefined} aria-describedby={`c-${nome}-erro`} />
        : <input id={`c-${nome}`} name={nome} type={props.type ?? 'text'} autoComplete={props.autoComplete ?? 'off'}
                 value={form[nome]} onChange={handleChange}
                 aria-invalid={erros[nome] ? 'true' : undefined} aria-describedby={`c-${nome}-erro`} />}
      <p className="field__error" id={`c-${nome}-erro`} hidden={!erros[nome]}>{erros[nome]}</p>
    </div>
  )

  return (
    <>
      <NavKit />
      <main id="top">
        <section className="section secao-livre" aria-labelledby="contato-h">
          <div className="wrap">
            <div className="grid grid--top">
              <div className="span-5 stack-5">
                <h1 id="contato-h" className="t-h2">Fale com a Cangaço</h1>
                <p className="t-lead">Pedidos, tabela de atacado e dúvidas: o caminho mais rápido é o WhatsApp. Para o resto, mande uma mensagem pelo formulário.</p>
                <div className="btn-row">
                  <a className="btn btn--secondary" href={LINK_WHATSAPP_SITE} target="_blank" rel="noopener noreferrer">Abrir conversa no WhatsApp</a>
                </div>
                <ul className="rows contato__rows">
                  <li><span className="rows__name">WhatsApp</span><span className="rows__value">(61) 99377-9722 · (61) 98427-4420</span></li>
                  <li><span className="rows__name">E-mail</span><a className="rows__value link" href="mailto:empresacangaco@gmail.com">empresacangaco@gmail.com</a></li>
                  <li><span className="rows__name">Instagram</span><a className="rows__value link" href="https://www.instagram.com/cangaco.br/" target="_blank" rel="noopener noreferrer">@cangaco.br</a></li>
                </ul>
              </div>

              <form className="form-contato span-6 start-7" onSubmit={handleSubmit} noValidate>
                {campo('nome', 'Nome', { autoComplete: 'name' })}
                {campo('email', 'E-mail', { type: 'email', autoComplete: 'email' })}
                {campo('assunto', 'Assunto', { full: true })}
                {campo('mensagem', 'Mensagem', { textarea: true })}
                <div className="btn-row">
                  <button type="submit" className="btn btn--secondary" disabled={status === 'sending'}>
                    {status === 'sending' ? 'Enviando a mensagem…' : 'Enviar mensagem'}
                  </button>
                </div>
                <p className="form__status" role="status">
                  {status === 'ok' && 'Sua mensagem foi enviada. Respondemos pelo e-mail que você escreveu.'}
                  {status === 'error' && 'A mensagem não foi enviada. Tente de novo ou fale com a gente pelo WhatsApp.'}
                </p>
              </form>
            </div>
          </div>
        </section>
      </main>
      <FooterKit />
    </>
  )
}
