<script setup lang="ts">
import { computed } from 'vue'
import { themeExperience } from '@renderer/themes/experiences'
import { useAppearance } from '@renderer/stores/appearance'

const { state } = useAppearance()
const experience = computed(() => themeExperience(state.themeId))
</script>

<template>
  <section class="dashboard-host">
    <component :is="experience.dashboard" :key="state.themeId" />
  </section>
</template>

<style scoped>
.dashboard-host {
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
</style>
