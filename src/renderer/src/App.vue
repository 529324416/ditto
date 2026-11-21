<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import AppStatusBar from '@renderer/components/AppStatusBar.vue'
import AppTitleBar from '@renderer/components/AppTitleBar.vue'
import CommandPalette from '@renderer/components/CommandPalette.vue'
import MediaViewer from '@renderer/components/MediaViewer.vue'
import NoticeMessageBox from '@renderer/components/NoticeMessageBox.vue'
import ThemeAtmosphere from '@renderer/components/ThemeAtmosphere.vue'
import { closeCommandPalette, commandPaletteOpen } from '@renderer/stores/ui'

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && commandPaletteOpen.value) {
    closeCommandPalette()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="app-shell">
    <ThemeAtmosphere />
    <AppTitleBar />
    <main class="app-main">
      <RouterView v-slot="{ Component }">
        <Transition name="route" mode="out-in">
          <component :is="Component" :key="$route.fullPath" />
        </Transition>
      </RouterView>
    </main>
    <AppStatusBar />
    <CommandPalette />
    <MediaViewer />
    <NoticeMessageBox />
  </div>
</template>

<style scoped>
.app-shell {
  display: grid;
  grid-template-rows: var(--header-height) minmax(0, 1fr) var(--status-height);
  width: 100%;
  height: 100%;
}

.app-main {
  position: relative;
  min-height: 0;
  overflow: hidden;
}
</style>
