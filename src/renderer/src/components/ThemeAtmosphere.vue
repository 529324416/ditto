<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch, watchEffect } from 'vue'
import { activeTheme } from '@renderer/stores/appearance'
import { hydrateWallpaper, wallpaperBackground } from '@renderer/stores/wallpaper'
import {
  hasBackdrop as hasTechwearBackdrop,
  state as techwearBackdropState
} from '@renderer/stores/techwear-backdrop'

const isTechwear = computed(() => activeTheme.value.id === 'techwear')

function loadWallpaper(): void {
  if (isTechwear.value) void hydrateWallpaper()
}

onMounted(loadWallpaper)
watch(isTechwear, loadWallpaper)

watchEffect(() => {
  document.documentElement.style.setProperty(
    '--tw-wallpaper',
    isTechwear.value ? wallpaperBackground.value : 'none'
  )
})

watchEffect(() => {
  const custom = isTechwear.value && hasTechwearBackdrop.value
  document.documentElement.classList.toggle('tw-custom-backdrop', custom)
  if (custom && techwearBackdropState.dataUrl) {
    document.documentElement.style.setProperty(
      '--tw-custom-backdrop',
      `url("${techwearBackdropState.dataUrl}")`
    )
  } else {
    document.documentElement.style.removeProperty('--tw-custom-backdrop')
  }
})

onBeforeUnmount(() => {
  document.documentElement.style.removeProperty('--tw-wallpaper')
  document.documentElement.style.removeProperty('--tw-custom-backdrop')
  document.documentElement.classList.remove('tw-custom-backdrop')
})
</script>

<template>
  <div class="theme-atmosphere" aria-hidden="true">
    <div class="theme-atmosphere__grid" />
    <div class="theme-atmosphere__scanlines" />
    <div class="theme-atmosphere__vignette" />
    <div class="theme-atmosphere__sweep" />
    <div class="theme-atmosphere__hazard" />
    <div class="theme-atmosphere__meta">
      <span>SECTOR 05</span>
      <span>TACTICAL DECK</span>
      <span>GRM-05</span>
    </div>
    <div class="theme-atmosphere__frame">
      <span class="theme-atmosphere__corner theme-atmosphere__corner--tl" />
      <span class="theme-atmosphere__corner theme-atmosphere__corner--tr" />
      <span class="theme-atmosphere__corner theme-atmosphere__corner--bl" />
      <span class="theme-atmosphere__corner theme-atmosphere__corner--br" />
    </div>
  </div>
</template>

<style scoped>
.theme-atmosphere {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: none;
  overflow: hidden;
  pointer-events: none;
}

.theme-atmosphere__grid,
.theme-atmosphere__scanlines,
.theme-atmosphere__vignette,
.theme-atmosphere__sweep {
  position: absolute;
  inset: 0;
}

.theme-atmosphere__sweep,
.theme-atmosphere__hazard,
.theme-atmosphere__meta {
  display: none;
}

.theme-atmosphere__frame {
  position: absolute;
  inset: 7px;
  pointer-events: none;
}

.theme-atmosphere__corner {
  position: absolute;
  width: 18px;
  height: 18px;
  border-color: currentColor;
  border-style: solid;
}

.theme-atmosphere__corner--tl {
  top: 0;
  left: 0;
  border-width: 1px 0 0 1px;
}

.theme-atmosphere__corner--tr {
  top: 0;
  right: 0;
  border-width: 1px 1px 0 0;
}

.theme-atmosphere__corner--bl {
  bottom: 0;
  left: 0;
  border-width: 0 0 1px 1px;
}

.theme-atmosphere__corner--br {
  right: 0;
  bottom: 0;
  border-width: 0 1px 1px 0;
}
</style>
