<script setup lang="ts">
import { computed } from 'vue'
import {
  dashboardSummaryWidget,
  type DashboardWidgetVariant
} from '@renderer/features/dashboard/summary'

const props = defineProps<{
  id: string
  variant: DashboardWidgetVariant
}>()

const widget = computed(() => dashboardSummaryWidget(props.id))
</script>

<template>
  <component :is="widget.component" v-if="widget" :variant="props.variant" />
</template>
