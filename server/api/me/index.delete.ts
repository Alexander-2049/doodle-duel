/**
 * DELETE /api/me — delete the account (GDPR: the right to erasure). The games it hosted stay, because other people
 * played them, but no longer point to the account; they expire with everything else after 30 days. Own theme
 * packs are personal and are deleted with the account.
 */
export default defineEventHandler(async (event) => {
  rateLimit(event, 'auth:delete', 5, 60_000)
  const { user } = await requireUserSession(event)
  const repos = useRepositories()
  await (await repos.rooms()).forgetOwner(user.id)
  await (await repos.themePacks()).deleteByOwner(user.id)
  await (await repos.users()).delete(user.id)
  await clearUserSession(event)
  setResponseStatus(event, 204)
  return null
})
