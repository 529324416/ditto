<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { settingsSectionFromParam } from './sections'

const route = useRoute()
const active = computed(() => settingsSectionFromParam(route.params.section))
</script>

<template>
  <component :is="active.component" :key="active.id" />
</template>
