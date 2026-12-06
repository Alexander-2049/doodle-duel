import { z } from 'zod'

/** Optional accounts (spec J5, ADR-0005). Emails are compared in lower case. */
export const EmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email())
export const PASSWORD_MIN = 8
export const PasswordSchema = z.string().min(PASSWORD_MIN).max(128)
export const AccountNameSchema = z.string().trim().min(2).max(32)

export const RegisterRequestSchema = z.object({
  email: EmailSchema,
  password: PasswordSchema,
  name: AccountNameSchema,
})
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>

export const LoginRequestSchema = z.object({
  email: EmailSchema,
  // No length rules on login: a wrong password is just wrong (the rules may change, old passwords stay valid).
  password: z.string().min(1).max(128),
})

export const PublicUserSchema = z.object({ id: z.string(), name: z.string(), email: z.string() })
export type PublicUser = z.infer<typeof PublicUserSchema>

/** One game in "my games" (AC4.2), built by an aggregation with $lookup over drawings and votes. */
export const MyGameSchema = z.object({
  id: z.string(),
  code: z.string(),
  createdAt: z.number(),
  status: z.enum(['lobby', 'drawing', 'voting', 'results', 'finished']),
  rounds: z.number().int(),
  participants: z.number().int(),
  drawings: z.number().int(),
  votes: z.number().int(),
  winner: z.string().nullable(),
})
export type MyGame = z.infer<typeof MyGameSchema>
