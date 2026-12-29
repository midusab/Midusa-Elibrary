import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  build: {
    // Target modern browsers — smaller output, faster parse
    target: 'es2015',
    // Inline assets smaller than 4 KB to avoid extra HTTP requests
    assetsInlineLimit: 4096,
    // Split CSS per chunk for faster initial CSS loads
    cssCodeSplit: true,
    // No source maps in production (reduces bundle size)
    sourcemap: false,
    // Let Vite 8 / Rolldown split async-only libraries (Firebase, Framer Motion, Three.js)
    // automatically so lazy vendor chunks are never pulled into the initial entry preload list.
    chunkSizeWarningLimit: 600,
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
})
