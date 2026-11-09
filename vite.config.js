import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // No "npm run dev" as funções /api não existem localmente: usa as do site publicado
  server: {
    proxy: {
      '/api': { target: 'https://www.cangacoalimentos.com.br', changeOrigin: true },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // O Firebase (≈550 kB) fica num arquivo próprio, baixado só por quem abre o painel /admin
        manualChunks: id => (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase') ? 'firebase' : undefined),
      },
    },
    // O maior arquivo é o do Firebase, só do painel; o site público fica bem abaixo disso
    chunkSizeWarningLimit: 600,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
})
