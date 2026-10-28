import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

export interface ClockValue {
  time: string
  date: string
  weekday: string
  isoDate: string
  greeting: string
}

function formatClock(): ClockValue {
  const now = new Date()
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(now)

  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })
    .format(now)
    .toUpperCase()
  const date = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short'
  })
    .format(now)
    .toUpperCase()
  const isoDate = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now)

  const hour = now.getHours()
  const greeting =
    hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.'

  return { time, date, weekday, isoDate, greeting }
}

export function useClock(): { clock: Ref<ClockValue> } {
  const clock = ref<ClockValue>(formatClock())
  let timer: number | undefined

  onMounted(() => {
    timer = window.setInterval(() => {
      clock.value = formatClock()
    }, 1000)
  })

  onBeforeUnmount(() => {
    if (timer) window.clearInterval(timer)
  })

  return { clock }
}
