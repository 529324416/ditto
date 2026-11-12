<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { isSettingsSectionId, SETTINGS_SECTIONS, SETTINGS_TOOLS } from './sections'

const route = useRoute()

const activeId = computed(() => {
  const value = route.params.section
  return isSettingsSectionId(value) ? value : 'appearance'
})

const groups = computed(() => {
  const result: { label: string; items: (typeof SETTINGS_SECTIONS)[number][] }[] = []
  for (const section of SETTINGS_SECTIONS) {
    const existing = result.find((group) => group.label === section.group)
    if (existing) existing.items.push(section)
    else result.push({ label: section.group, items: [section] })
  }
  return result
})

function isToolActive(path: string): boolean {
  return route.path === path || route.path.startsWith(`${path}/`)
}
</script>

<template>
  <aside class="settings-nav" aria-label="Settings sections">
    <div v-for="group in groups" :key="group.label" class="settings-nav__group">
      <span class="settings-nav__label">{{ group.label }}</span>
      <RouterLink
        v-for="section in group.items"
        :key="section.id"
        :to="`/settings/${section.id}`"
        class="settings-nav__link"
        :class="{ 'is-active': activeId === section.id }"
        :aria-current="activeId === section.id ? 'page' : undefined"
      >
        <component :is="section.icon" :size="17" :stroke-width="1.5" />
        <span class="settings-nav__copy">
          <strong>{{ section.title }}</strong>
          <small>{{ section.zh }}</small>
        </span>
      </RouterLink>
    </div>

    <div class="settings-nav__group settings-nav__tools">
      <span class="settings-nav__label">TOOLS</span>
      <RouterLink
        v-for="tool in SETTINGS_TOOLS"
        :key="tool.path"
        :to="tool.path"
        class="settings-nav__link settings-nav__link--tool"
        :class="{ 'is-active': isToolActive(tool.path) }"
      >
        <component :is="tool.icon" :size="16" :stroke-width="1.5" />
        <span class="settings-nav__copy">
          <strong>{{ tool.label }}</strong>
          <small>{{ tool.zh }}</small>
        </span>
      </RouterLink>
    </div>
  </aside>
</template>
