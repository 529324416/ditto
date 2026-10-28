<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'orbit' | 'quadrant' | 'wire'
  }>(),
  { variant: 'orbit' }
)
</script>

<template>
  <svg
    class="line-art"
    :class="`line-art--${variant}`"
    viewBox="0 0 320 320"
    fill="none"
    aria-hidden="true"
  >
    <template v-if="variant === 'orbit'">
      <circle cx="298" cy="18" r="252" stroke="currentColor" stroke-opacity="0.22" />
      <circle cx="298" cy="18" r="184" stroke="currentColor" stroke-opacity="0.34" />
      <circle cx="298" cy="18" r="118" stroke="currentColor" stroke-opacity="0.48" />
      <path d="M46 320V138L298 18" stroke="currentColor" stroke-opacity="0.3" />
      <path d="M92 320V174" stroke="currentColor" stroke-opacity="0.18" />
    </template>

    <template v-else-if="variant === 'quadrant'">
      <path d="M12 308A296 296 0 0 1 308 12" stroke="currentColor" stroke-opacity="0.35" />
      <path d="M72 308A236 236 0 0 1 308 72" stroke="currentColor" stroke-opacity="0.22" />
      <path d="M132 308A176 176 0 0 1 308 132" stroke="currentColor" stroke-opacity="0.16" />
      <path d="M188 308V132H308" stroke="currentColor" stroke-opacity="0.25" />
      <circle cx="308" cy="12" r="3" fill="currentColor" />
    </template>

    <template v-else>
      <path d="M0 160H320M160 0V320" stroke="currentColor" stroke-opacity="0.12" />
      <path d="M40 0V320M80 0V320M120 0V320M200 0V320M240 0V320M280 0V320" stroke="currentColor" stroke-opacity="0.06" />
      <path d="M0 40H320M0 80H320M0 120H320M0 200H320M0 240H320M0 280H320" stroke="currentColor" stroke-opacity="0.06" />
      <circle cx="160" cy="160" r="104" stroke="currentColor" stroke-opacity="0.22" />
      <circle cx="160" cy="160" r="58" stroke="currentColor" stroke-opacity="0.3" />
    </template>
  </svg>
</template>

<style scoped>
.line-art {
  position: absolute;
  pointer-events: none;
  color: currentColor;
}
</style>
