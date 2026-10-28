/// <reference types="vite/client" />

import type { DittoBridge } from '../../shared/ipc'

declare global {
  interface Window {
    ditto?: DittoBridge
  }

  interface Document {
    startViewTransition?: (update: () => void) => {
      finished: Promise<void>
      ready: Promise<void>
      updateCallbackDone: Promise<void>
    }
  }
}

export {}
