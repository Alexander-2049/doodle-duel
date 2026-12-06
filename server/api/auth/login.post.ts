import { LoginRequestSchema, type PublicUser } from '#shared/schemas/account'

// Compared against when the email is unknown, so both cases take the same time (no account enumeration).
let dummyHash: Promise<string> | null = null

/** POST /api/auth/login — sign in with email and password. */
export default defineEventHandler(async (event): Promise<PublicUser> => {
  rateLimit(event, 'auth:login', 10, 60_000)
  const body = await readBody$(event, LoginRequestSchema)
  const doc = await (await useRepositories().users()).findByEmail(body.email)
  dummyHash ??= hashPassword('not-a-real-password-just-for-timing')
  const ok = await verifyPassword(doc?.passwordHash ?? (await dummyHash), body.password)
  if (!doc || !ok)
    throw createError({
      statusCode: 401,
      message: 'Wrong email or password.',
      data: { code: 'bad_credentials' },
    })
  const user = { id: doc._id.toHexString(), name: doc.name, email: doc.email }
  await setUserSession(event, { user, loggedInAt: Date.now() })
  return user
})
