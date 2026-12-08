import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  main: {
    // wireclaw is ESM-only; bundle it into the CJS main output instead of
    // leaving a runtime require() of an external ESM package.
    plugins: [externalizeDepsPlugin({ exclude: ['wireclaw'] })],
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    }
  },
  renderer: {
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          panel: resolve('src/renderer/panel.html'),
          messageBox: resolve('src/renderer/message-box.html'),
          toolbar: resolve('src/renderer/toolbar.html'),
          result: resolve('src/renderer/result.html'),
          explain: resolve('src/renderer/explain.html'),
          search: resolve('src/renderer/search.html')
        }
      }
    },
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    plugins: [vue()]
  }
})
