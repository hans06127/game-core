import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

export default defineConfig({
  plugins: [
    vue(),
    AutoImport({
      imports: ['vue'],
      include: [/\.vue$/, /\.vue\?vue/],
      dts: resolve(import.meta.dirname, 'auto-imports.d.ts'),
    }),
    Components({
      dirs: [resolve(import.meta.dirname, 'src/components')],
      extensions: ['vue'],
      deep: false,
      resolvers: [ElementPlusResolver()],
      dts: resolve(import.meta.dirname, 'components.d.ts'),
    }),
    {
      name: 'system-ui-external-font',
      enforce: 'post',
      generateBundle: {
        order: 'post',
        handler(_, bundle) {
          let extracted = false
          for (const item of Object.values(bundle)) {
            if (
              item.type !== 'asset' ||
              !item.fileName.endsWith('.css') ||
              typeof item.source !== 'string'
            )
              continue
            item.source = item.source.replace(/data:font\/woff2;base64,[A-Za-z0-9+/=]+/g, () => {
              extracted = true
              return './system-font.woff2'
            })
          }
          if (extracted) {
            this.emitFile({
              type: 'asset',
              fileName: 'system-font.woff2',
              source: readFileSync(resolve(import.meta.dirname, 'src/SourceHanSerifTC-VF.woff2')),
            })
            this.emitFile({
              type: 'asset',
              fileName: 'system-font-license.txt',
              source: readFileSync(resolve(import.meta.dirname, 'src/system-font-license.txt')),
            })
          }
        },
      },
    },
  ],
  build: {
    lib: {
      entry: resolve(import.meta.dirname, 'src/index.ts'),
      name: 'SystemUi',
      fileName: 'system-ui',
    },
    rollupOptions: {
      external: ['vue', 'element-plus'],
      output: { globals: { vue: 'Vue', 'element-plus': 'ElementPlus' } },
    },
    cssCodeSplit: false,
  },
})
