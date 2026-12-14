import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const supabaseTarget = env.VITE_SUPABASE_URL?.replace(/\/rest\/v1\/?$/, '')

  return {
    devtools: {
      // Remove this `apply` property to enable devtools for build as well
      apply: 'serve',
    },
    plugins: [react()],
    server: supabaseTarget
      ? {
          proxy: {
            '/supabase': {
              target: supabaseTarget,
              changeOrigin: true,
              rewrite: (path) => path.replace(/^\/supabase/, ''),
              ws: true,
            },
          },
        }
      : undefined,
  }
})
