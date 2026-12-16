import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { resolve } from 'node:path'

export default defineConfig({
  root: resolve(import.meta.dirname, 'demo'),
  plugins: [
    vue(),
    AutoImport({
      imports: ['vue'],
      include: [/\.vue$/, /\.vue\?vue/],
      dts: resolve(import.meta.dirname, 'demo/auto-imports.d.ts'),
    }),
    Components({
      dirs: [resolve(import.meta.dirname, 'demo'), resolve(import.meta.dirname, 'src/components')],
      extensions: ['vue'],
      deep: false,
      resolvers: [ElementPlusResolver()],
      dts: resolve(import.meta.dirname, 'demo/components.d.ts'),
    }),
  ],
})
