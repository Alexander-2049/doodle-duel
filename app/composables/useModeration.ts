import type { Ref } from 'vue'

/**
 * Host moderation of drawings: `PATCH /api/games/{id}/drawings/{round}/{participantId}`. The projector learns the
 * result from the server (`phase.hidden` over the WebSocket, or the returned value in the gallery), so a
 * second host screen stays in sync too.
 */
export function useModeration(gameId: Ref<string | null | undefined>) {
  const busy = ref(new Set<string>())
  const failed = ref(false)

  async function setHidden(round: number, participantId: string, hidden: boolean): Promise<boolean> {
    if (!gameId.value) return false
    const key = `${round}:${participantId}`
    busy.value = new Set(busy.value).add(key)
    failed.value = false
    try {
      await $fetch(`/api/games/${gameId.value}/drawings/${round}/${encodeURIComponent(participantId)}`, {
        method: 'PATCH',
        body: { hidden },
      })
      return true
    } catch {
      failed.value = true
      return false
    } finally {
      const next = new Set(busy.value)
      next.delete(key)
      busy.value = next
    }
  }

  return { setHidden, busy, failed }
}
