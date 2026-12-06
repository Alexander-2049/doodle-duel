import { describe, expect, it } from 'vitest'
import { LoginRequestSchema, RegisterRequestSchema } from '#shared/schemas/account'

describe('account schemas', () => {
  const ok = { email: '  Anna@Example.COM ', password: 'correct horse', name: ' Anna ' }

  it('normalises email (trim, lower case) and name', () => {
    expect(RegisterRequestSchema.parse(ok)).toEqual({
      email: 'anna@example.com',
      password: 'correct horse',
      name: 'Anna',
    })
  })

  it('rejects bad emails, short or huge passwords and short names, with the field in the issue path', () => {
    const issues = (input: object) =>
      RegisterRequestSchema.safeParse({ ...ok, ...input }).error?.issues.map((i) => i.path.join('.'))
    expect(issues({ email: 'anna@' })).toEqual(['email'])
    expect(issues({ password: '1234567' })).toEqual(['password'])
    expect(issues({ password: 'x'.repeat(129) })).toEqual(['password'])
    expect(issues({ name: 'A' })).toEqual(['name'])
    expect(RegisterRequestSchema.safeParse({ ...ok, password: '12345678' }).success).toBe(true)
  })

  it('login accepts any non-empty password (old passwords stay valid if the rules change)', () => {
    expect(LoginRequestSchema.safeParse({ email: 'a@b.lv', password: 'x' }).success).toBe(true)
    expect(LoginRequestSchema.safeParse({ email: 'a@b.lv', password: '' }).success).toBe(false)
  })
})
