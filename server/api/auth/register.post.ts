import { RegisterRequestSchema, type PublicUser } from '#shared/schemas/account'
import { DuplicateEmailError } from '../../repositories/users'

/** POST /api/auth/register — create an optional account and sign in (sealed session cookie). */
export default defineEventHandler(async (event): Promise<PublicUser> => {
  rateLimit(event, 'auth:register', 5, 60_000)
  const body = await readBody$(event, RegisterRequestSchema)
  const users = await useRepositories().users()
  const user = await users
    .create({ email: body.email, name: body.name, passwordHash: await hashPassword(body.password) })
    .catch((err: unknown) => {
      if (err instanceof DuplicateEmailError)
        throw createError({
          statusCode: 409,
          message: 'An account with this email already exists.',
          data: { code: 'email_taken' },
        })
      throw err
    })
  await setUserSession(event, { user, loggedInAt: Date.now() })
  setResponseStatus(event, 201)
  return user
})
