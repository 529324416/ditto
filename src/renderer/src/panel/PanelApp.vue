<script setup lang="ts">
import { computed } from 'vue'
import { findPanel } from '@renderer/tools/panels/registry'
import MediaViewer from '@renderer/components/MediaViewer.vue'

const panelId = computed(() => new URLSearchParams(window.location.search).get('panel') ?? '')
const definition = computed(() => findPanel(panelId.value))
</script>

<template>
  <component :is="definition.component" v-if="definition" :panel-id="panelId" />
  <div v-else class="panel-missing">
    <strong>UNKNOWN PANEL</strong>
    <span>{{ panelId || 'missing panel id' }}</span>
  </div>
  <MediaViewer />
</template>
