<script setup lang="ts">
import AiChatPanel from '@renderer/features/ai/chat/AiChatPanel.vue'
import { closeNotesSidebar } from './store'
</script>

<template>
  <AiChatPanel embedded @close="closeNotesSidebar" />
</template>
