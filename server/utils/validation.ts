import type { H3Event } from 'h3'
import type { z } from 'zod'

/** Reads and validates a JSON body; responds 400 with field errors on failure. */
export async function readBody$<T extends z.ZodType>(event: H3Event, schema: T): Promise<z.output<T>> {
  const body = await readBody(event).catch(() => undefined)
  const parsed = schema.safeParse(body ?? {})
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: parsed.error.issues[0]?.message ?? 'Invalid request',
      data: { issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
    })
  }
  return parsed.data
}

export function parseParam<T extends z.ZodType>(value: unknown, schema: T, name = 'parameter'): z.output<T> {
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw createError({ statusCode: 400, message: `Invalid ${name}` })
  return parsed.data
}

export function setSessionCookie(event: H3Event, name: string, value: string): void {
  setCookie(event, name, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: getRequestProtocol(event, { xForwardedProto: true }) === 'https',
    path: '/',
    maxAge: 60 * 60 * 24,
  })
}
