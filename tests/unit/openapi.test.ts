import { readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildOpenApi, OPERATIONS } from '../../server/utils/openapi'

/** `server/api/rooms/[code]/join.post.ts` → `POST /api/rooms/{code}/join`. */
function routesOnDisk(dir = 'server/api'): string[] {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  return files.map((f) => {
    const rel = relative('server/api', join(f.parentPath, f.name)).split(sep).join('/')
    const m = rel.match(/^(.*?)\.(get|post|put|patch|delete)\.ts$/)!
    const path = `/api/${m[1]}`.replace(/\/index$/, '').replace(/\[(\w+)\]/g, '{$1}')
    return `${m[2]!.toUpperCase()} ${path}`
  })
}

describe('OpenAPI description', () => {
  const doc = buildOpenApi()

  it('describes exactly the endpoints that exist (no missing, no stale ones)', () => {
    expect(Object.keys(OPERATIONS).sort()).toEqual(routesOnDisk().sort())
  })

  it('is OpenAPI 3.1 with resolvable $refs and declared path parameters', () => {
    expect(doc.openapi).toBe('3.1.0')
    const text = JSON.stringify(doc)
    for (const m of text.matchAll(/"\$ref":"#\/components\/(\w+)\/([^"]+)"/g)) {
      const section = (doc.components as Record<string, Record<string, unknown>>)[m[1]!]
      expect(section?.[m[2]!], m[0]).toBeDefined()
    }
    for (const [path, ops] of Object.entries(doc.paths)) {
      const inPath = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
      for (const op of Object.values(ops) as { parameters?: { name: string; in: string }[] }[]) {
        const declared = (op.parameters ?? []).filter((p) => p.in === 'path').map((p) => p.name)
        expect(declared.sort(), path).toEqual([...inPath].sort())
      }
    }
  })

  it('one component per schema; request bodies and responses point to the right one', () => {
    const names = Object.keys(doc.components.schemas)
    expect(names).toEqual([...new Set(names)])
    const post = doc.paths['/api/theme-packs']!.post as {
      requestBody: { content: { 'application/json': { schema: { $ref: string } } } }
      responses: Record<string, { content?: { 'application/json': { schema: { $ref: string } } } }>
    }
    expect(post.requestBody.content['application/json'].schema.$ref).toBe(
      '#/components/schemas/ThemePackInput',
    )
    expect(post.responses['201']!.content!['application/json'].schema.$ref).toBe(
      '#/components/schemas/ThemePack',
    )
    // The response shape has the server's fields, the request shape does not.
    const out = doc.components.schemas.ThemePack as { properties: Record<string, unknown> }
    const inp = doc.components.schemas.ThemePackInput as { properties: Record<string, unknown> }
    expect(Object.keys(out.properties)).toContain('builtIn')
    expect(Object.keys(inp.properties)).not.toContain('builtIn')
  })

  it('request bodies use the validation rules (limits come from the Zod schemas)', () => {
    const pack = doc.components.schemas.ThemePackInput as {
      properties: { prompts: { minItems: number; maxItems: number } }
    }
    expect(pack.properties.prompts).toMatchObject({ minItems: 3, maxItems: 100 })
    expect(Object.keys(doc.paths['/api/theme-packs/{id}']!)).toEqual(
      expect.arrayContaining(['get', 'put', 'delete']),
    )
  })
})
