import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages のサブパス配信でも動くように相対パスにする
  base: './',
});
