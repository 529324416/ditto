<script setup lang="ts">
import UiButton from '@renderer/ui/UiButton.vue'
import UiModal from '@renderer/ui/UiModal.vue'

withDefaults(
  defineProps<{
    open: boolean
    kicker?: string
    title: string
    message: string
    confirmLabel?: string
    busy?: boolean
    danger?: boolean
  }>(),
  {
    kicker: 'PROJECT REPOSITORY',
    confirmLabel: 'DELETE',
    busy: false,
    danger: false
  }
)

const emit = defineEmits<{ confirm: []; close: [] }>()
</script>

<template>
  <UiModal
    :open="open"
    :kicker="kicker"
    :title="title"
    role="alertdialog"
    layer="confirm"
    modal-class="todo-confirm-modal"
    @close="emit('close')"
  >
    <p class="todo-confirm__message">{{ message }}</p>
    <template #footer>
      <UiButton size="sm" @click="emit('close')">CANCEL</UiButton>
      <UiButton
        size="sm"
        :variant="danger ? 'danger' : 'primary'"
        :disabled="busy"
        @click="emit('confirm')"
      >
        {{ busy ? 'WORKING…' : confirmLabel }}
      </UiButton>
    </template>
  </UiModal>
</template>

<style scoped>
.todo-confirm__message {
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 14px;
  line-height: 1.6;
}
</style>
