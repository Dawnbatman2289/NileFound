import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({command, mode}) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const warnMissingAppCheckKey = {
    name: 'info-missing-appcheck-site-key',
    buildStart() {
      if (command === 'build' && !env.VITE_FIREBASE_APPCHECK_SITE_KEY?.trim()) {
        console.info(
          '\n[NileFound] Info: VITE_FIREBASE_APPCHECK_SITE_KEY is not set. ' +
          'App Check is optional on the Spark plan and remains disabled in this build.\n'
        );
      }
    },
  };

  return {
    plugins: [react(), tailwindcss(), warnMissingAppCheckKey],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: (id) => {
            if (
              id.includes('/@firebase/firestore') ||
              id.includes('/firebase/firestore') ||
              id.includes('/@firebase/webchannel-wrapper')
            ) {
              return 'firebase-firestore';
            }
            if (id.includes('/@firebase/storage') || id.includes('/firebase/storage')) {
              return 'firebase-storage';
            }
            if (id.includes('/@firebase/app-check') || id.includes('/firebase/app-check')) {
              return 'firebase-app-check';
            }
            if (id.includes('/node_modules/firebase/') || id.includes('/node_modules/@firebase/')) {
              return 'firebase-auth';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
