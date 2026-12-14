import { defineConfig } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';

export default defineConfig({
  base: '/draw/',
  plugins: [uni()],
  server: {
    port: 5173,
    proxy: {
      '/auth': { target: 'http://127.0.0.1:8092', changeOrigin: true },
      '/room': { target: 'http://127.0.0.1:8092', changeOrigin: true },
      // /draw/ 也是 H5 开发基址，只代理业务接口，让 Vite 提供本地脚本、图片和音轨。
      '^/draw/(?:api|auth|oauth|room|draw|words|paintings|favorites|ranking|game-user|game|report|health)(?:/|[?]|$)': {
        target: 'http://127.0.0.1:8092', changeOrigin: true
      },
      '/draw/ws/': { target: 'ws://127.0.0.1:8092', ws: true, changeOrigin: true },
      '/ranking': { target: 'http://127.0.0.1:8092', changeOrigin: true },
      '/game-user': { target: 'http://127.0.0.1:8092', changeOrigin: true },
      '/game': { target: 'http://127.0.0.1:8092', changeOrigin: true },
      '/report': { target: 'http://127.0.0.1:8092', changeOrigin: true },
      '/health': { target: 'http://127.0.0.1:8092', changeOrigin: true },
      '/ws': { target: 'ws://127.0.0.1:8092', ws: true, changeOrigin: true }
    }
  }
});
