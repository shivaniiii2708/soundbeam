import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
      },
      manifest: {
        name: 'SoundBeam — Air-Gapped Audio Transfer',
        short_name: 'SoundBeam',
        description: 'Zero Wi-Fi, Zero Bluetooth acoustic data transfer',
        theme_color: '#060b14',
        background_color: '#060b14',
        display: 'standalone',
      },
    }),
  ],
});