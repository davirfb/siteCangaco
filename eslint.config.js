import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'

export default [
  { ignores: ['dist/', 'node_modules/', 'public/'] },
  js.configs.recommended,

  // Site e painel (navegador)
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    settings: { react: { version: '18.3' } },
    plugins: { react, 'react-hooks': reactHooks },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules,
      ...reactHooks.configs.recommended.rules,
      'react/prop-types': 'off',
      'react/no-unescaped-entities': 'off',
      // O painel roda no navegador: nada de Firebase Admin (só existe no servidor)
      'no-restricted-imports': ['error', { patterns: [{ group: ['firebase-admin', 'firebase-admin/*', '**/api/**'], message: 'Código do servidor não pode ir para o navegador.' }] }],
    },
  },

  // Funções da Vercel (Node)
  {
    files: ['api/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.node },
  },

  // Código usado pelos dois lados: não depende de navegador nem de Node
  {
    files: ['shared/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { Intl: 'readonly', setTimeout: 'readonly', URLSearchParams: 'readonly' } },
  },

  // Testes
  {
    files: ['tests/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
  },

  // Regras comuns
  {
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      // catch vazio só com comentário explicando (ex.: localStorage bloqueado)
      'no-empty': ['error', { allowEmptyCatch: false }],
    },
  },
]
