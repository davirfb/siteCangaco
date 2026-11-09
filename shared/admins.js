// Lista única de administradores, usada pelo painel (src/) e pelo servidor (api/).
// As Regras do Firestore (firestore.rules → isAdmin) têm uma cópia: ao mudar aqui, mude lá.
export const ADMINS = [
  'lilifortes@gmail.com',
  'empresacangaco@gmail.com',
  'luizcarlosribeirobezerra24@gmail.com',
  'lilirochafortesbezerra@gmail.com',
  'rochatiago2000@gmail.com',
  'davirochafortesbezerra@gmail.com',
]

export const ehEmailAdmin = email => !!email && ADMINS.includes(String(email).toLowerCase())
