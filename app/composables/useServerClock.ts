/**
 * Estimates the offset between the server clock and this device, using the lowest-latency
 * ping/pong sample (Cristian's algorithm). Timers are always computed in server time.
 */
export function useServerClock() {
  const offset = useState('server-clock-offset', () => 0)
  const rtt = useState<number | null>('server-clock-rtt', () => null)

  function sample(sentAt: number, serverTime: number, receivedAt = Date.now()) {
    const roundTrip = receivedAt - sentAt
    if (rtt.value === null || roundTrip <= rtt.value * 1.5) {
      offset.value = serverTime + roundTrip / 2 - receivedAt
    }
    rtt.value = rtt.value === null ? roundTrip : Math.round(rtt.value * 0.7 + roundTrip * 0.3)
  }

  const serverNow = () => Date.now() + offset.value
  return { offset, rtt, sample, serverNow }
}

/** Reactive "now" in server time, ticking every `intervalMs`. */
export function useServerNow(intervalMs = 250) {
  const { serverNow } = useServerClock()
  const now = ref(serverNow())
  let id: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    id = setInterval(() => (now.value = serverNow()), intervalMs)
  })
  onBeforeUnmount(() => clearInterval(id))
  return now
}
