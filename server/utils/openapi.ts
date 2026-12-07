import { z } from 'zod'
import {
  LoginRequestSchema,
  MyGameSchema,
  PublicUserSchema,
  RegisterRequestSchema,
} from '#shared/schemas/account'
import { PhotoUploadResponseSchema, UpdateMeRequestSchema } from '#shared/schemas/avatar'
import {
  GalleryDrawingSchema,
  GalleryQuerySchema,
  GameSchema,
  ModerateDrawingSchema,
  SiteStatsSchema,
} from '#shared/schemas/gallery'
import { HealthResponseSchema } from '#shared/schemas/health'
import {
  CreateRoomRequestSchema,
  CreateRoomResponseSchema,
  JoinRoomRequestSchema,
  PublicParticipantSchema,
  PublicRoomSchema,
} from '#shared/schemas/room'
import { ThemePackInputSchema, ThemePackSchema, ThemePackSummarySchema } from '#shared/schemas/theme-pack'
import { ClientMessageSchema, ServerMessageSchema } from '#shared/schemas/ws'

/**
 * OpenAPI 3.1 description of the REST API, generated from the same Zod schemas the handlers validate with
 * (`shared/schemas`), so it cannot drift from the code. Served at GET /api/openapi.json. A unit test checks that every
 * file in `server/api` has an operation here.
 */

type Schema = z.ZodType
type Op = {
  summary: string
  tag: string
  auth?: 'session' | 'host' | 'participant'
  params?: Record<string, string>
  query?: Schema
  body?: Schema
  ok: number
  res?: Schema
  /** Error statuses this operation can answer with (besides 400 for invalid input and 429). */
  errors?: number[]
}

const schemas: Record<string, Schema> = {
  LoginRequest: LoginRequestSchema,
  RegisterRequest: RegisterRequestSchema,
  PublicUser: PublicUserSchema,
  MyGame: MyGameSchema,
  PhotoUploadResponse: PhotoUploadResponseSchema,
  UpdateMeRequest: UpdateMeRequestSchema,
  Game: GameSchema,
  GalleryDrawing: GalleryDrawingSchema,
  ModerateDrawing: ModerateDrawingSchema,
  SiteStats: SiteStatsSchema,
  Health: HealthResponseSchema,
  CreateRoomRequest: CreateRoomRequestSchema,
  CreateRoomResponse: CreateRoomResponseSchema,
  JoinRoomRequest: JoinRoomRequestSchema,
  PublicParticipant: PublicParticipantSchema,
  PublicRoom: PublicRoomSchema,
  ThemePackInput: ThemePackInputSchema,
  ThemePack: ThemePackSchema,
  ThemePackSummary: ThemePackSummarySchema,
  WsClientMessage: ClientMessageSchema,
  WsServerMessage: ServerMessageSchema,
}

const array = (s: Schema) => z.array(s)
const ROOM = { code: 'Room code, 5 characters (spaces and dashes are ignored)' }
const GAME = { id: 'Game id: room code + creation time, e.g. `K7QX3-mfz1a2b3`' }
const PACK = { id: 'Built-in pack id (`classic`, `animals`, `campus`) or an own pack id (24 hex digits)' }

export const OPERATIONS: Record<string, Op> = {
  'GET /api/health': {
    tag: 'System',
    summary: 'Liveness and database check',
    ok: 200,
    res: HealthResponseSchema,
    errors: [503],
  },
  'GET /api/openapi.json': { tag: 'System', summary: 'This document', ok: 200 },
  'GET /api/join-origin': {
    tag: 'System',
    summary: 'The address phones should open (LAN IP instead of localhost)',
    ok: 200,
    res: z.object({ origin: z.string() }),
  },
  'POST /api/rooms': {
    tag: 'Rooms',
    summary: 'Create a room; sets the host cookie. Own theme packs need a signed-in owner',
    body: CreateRoomRequestSchema,
    ok: 201,
    res: CreateRoomResponseSchema,
    errors: [404, 503],
  },
  'GET /api/rooms/{code}': {
    tag: 'Rooms',
    summary: 'Public room state (+ whether you are its host, and your participant)',
    params: ROOM,
    ok: 200,
    res: PublicRoomSchema.extend({ isHost: z.boolean(), me: PublicParticipantSchema.nullable() }),
    errors: [404],
  },
  'DELETE /api/rooms/{code}': {
    tag: 'Rooms',
    summary: 'End the room',
    auth: 'host',
    params: ROOM,
    ok: 204,
    errors: [403, 404],
  },
  'POST /api/rooms/{code}/join': {
    tag: 'Rooms',
    summary: 'Join with a nickname and role; sets the participant cookie',
    params: ROOM,
    body: JoinRoomRequestSchema,
    ok: 201,
    res: PublicParticipantSchema,
    errors: [404, 409],
  },
  'GET /api/rooms/{code}/me': {
    tag: 'Rooms',
    summary: 'Your participant in this room',
    auth: 'participant',
    params: ROOM,
    ok: 200,
    res: PublicParticipantSchema,
    errors: [401, 404],
  },
  'PATCH /api/rooms/{code}/me': {
    tag: 'Rooms',
    summary: 'Change your nickname, avatar or role',
    auth: 'participant',
    params: ROOM,
    body: UpdateMeRequestSchema,
    ok: 200,
    res: PublicParticipantSchema,
    errors: [401, 404, 409],
  },
  'POST /api/avatars/photos': {
    tag: 'Avatars',
    summary: 'Upload an avatar photo (multipart `file`, re-encoded to WebP 256×256)',
    ok: 201,
    res: PhotoUploadResponseSchema,
    errors: [413, 415],
  },
  'GET /api/avatars/photos/{id}': {
    tag: 'Avatars',
    summary: 'An avatar photo (image/webp)',
    params: { id: 'Photo id' },
    ok: 200,
    errors: [404],
  },
  'GET /api/games/{id}': {
    tag: 'Gallery',
    summary: 'A game: players, rounds or chains, numbers',
    params: GAME,
    ok: 200,
    res: GameSchema,
    errors: [404],
  },
  'GET /api/games/{id}/drawings': {
    tag: 'Gallery',
    summary: 'Drawings of a game, filterable',
    params: GAME,
    query: GalleryQuerySchema,
    ok: 200,
    res: array(GalleryDrawingSchema),
    errors: [404],
  },
  'PATCH /api/games/{id}/drawings/{round}/{participantId}': {
    tag: 'Gallery',
    summary: 'Hide or show a drawing (moderation)',
    auth: 'host',
    params: { ...GAME, round: 'Round (or telephone step) number', participantId: 'Author' },
    body: ModerateDrawingSchema,
    ok: 200,
    res: z.object({ hidden: z.boolean() }),
    errors: [403, 404],
  },
  'GET /api/stats': {
    tag: 'Gallery',
    summary: 'Site-wide statistics (aggregation pipelines)',
    ok: 200,
    res: SiteStatsSchema,
  },
  'POST /api/auth/register': {
    tag: 'Accounts',
    summary: 'Create an account and sign in',
    body: RegisterRequestSchema,
    ok: 201,
    res: PublicUserSchema,
    errors: [409],
  },
  'POST /api/auth/login': {
    tag: 'Accounts',
    summary: 'Sign in',
    body: LoginRequestSchema,
    ok: 200,
    res: PublicUserSchema,
    errors: [401],
  },
  'POST /api/auth/logout': { tag: 'Accounts', summary: 'Sign out', ok: 204 },
  'GET /api/me/games': {
    tag: 'Accounts',
    summary: 'Games this account hosted',
    auth: 'session',
    ok: 200,
    res: array(MyGameSchema),
    errors: [401],
  },
  'DELETE /api/me': {
    tag: 'Accounts',
    summary: 'Delete the account and its theme packs',
    auth: 'session',
    ok: 204,
    errors: [401],
  },
  'GET /api/theme-packs': {
    tag: 'Theme packs',
    summary: 'Built-in packs, plus your own when signed in',
    ok: 200,
    res: array(ThemePackSummarySchema),
  },
  'POST /api/theme-packs': {
    tag: 'Theme packs',
    summary: 'Create an own pack (Location header points to it)',
    auth: 'session',
    body: ThemePackInputSchema,
    ok: 201,
    res: ThemePackSchema,
    errors: [401, 409],
  },
  'GET /api/theme-packs/{id}': {
    tag: 'Theme packs',
    summary: 'A built-in pack or one of yours',
    params: PACK,
    ok: 200,
    res: ThemePackSchema,
    errors: [404],
  },
  'PUT /api/theme-packs/{id}': {
    tag: 'Theme packs',
    summary: 'Replace name and ordered prompts (add, remove, reorder)',
    auth: 'session',
    params: PACK,
    body: ThemePackInputSchema,
    ok: 200,
    res: ThemePackSchema,
    errors: [401, 404],
  },
  'DELETE /api/theme-packs/{id}': {
    tag: 'Theme packs',
    summary: 'Delete an own pack',
    auth: 'session',
    params: PACK,
    ok: 204,
    errors: [401, 404],
  },
}

const ERROR_TEXT: Record<number, string> = {
  400: 'Invalid input (field errors in `data.issues`)',
  401: 'Not signed in / no participant cookie',
  403: 'Not allowed (e.g. not the host)',
  404: 'Not found (also: someone else’s resource)',
  409: 'Conflict (`data.code` says which rule)',
  413: 'File too large',
  415: 'Unsupported file type',
  429: 'Too many requests (Retry-After)',
  503: 'Database unavailable',
}

const json = (s: Schema, io: 'input' | 'output') => {
  const out = z.toJSONSchema(s, { io, unrepresentable: 'any', target: 'draft-2020-12' }) as Record<
    string,
    unknown
  >
  delete out.$schema
  return out
}
/** Schemas that describe what clients send: documented by their input shape (before defaults and transforms). */
const REQUESTS = new Set<Schema>([
  LoginRequestSchema,
  RegisterRequestSchema,
  UpdateMeRequestSchema,
  ModerateDrawingSchema,
  CreateRoomRequestSchema,
  JoinRoomRequestSchema,
  ThemePackInputSchema,
  ClientMessageSchema,
])
const ioOf = (s: Schema) => (REQUESTS.has(s) ? 'input' : 'output')
// Named schemas become $refs; anything else is inlined.
const named = new Map<Schema, string>(Object.entries(schemas).map(([k, v]) => [v, k]))
const ref = (s: Schema, io: 'input' | 'output') => {
  const name = named.get(s)
  return name ? { $ref: `#/components/schemas/${name}` } : json(s, io)
}

export function buildOpenApi(serverUrl = '/') {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const [key, op] of Object.entries(OPERATIONS)) {
    const [method, path] = key.split(' ') as [string, string]
    const parameters = [
      ...Object.entries(op.params ?? {}).map(([name, description]) => ({
        name,
        in: 'path',
        required: true,
        description,
        schema: { type: 'string' },
      })),
      ...Object.entries(
        (op.query && (json(op.query, 'input').properties as Record<string, unknown>)) ?? {},
      ).map(([name, schema]) => ({ name, in: 'query', required: false, schema })),
    ]
    const responses: Record<string, unknown> = {
      [op.ok]: op.res
        ? { description: 'OK', content: { 'application/json': { schema: ref(op.res, 'output') } } }
        : { description: op.ok === 204 ? 'No content' : 'OK' },
    }
    for (const code of [...(op.body || op.params || op.query ? [400] : []), ...(op.errors ?? []), 429])
      responses[code] = { $ref: `#/components/responses/E${code}` }
    paths[path] ??= {}
    paths[path][method.toLowerCase()] = {
      tags: [op.tag],
      summary: op.summary,
      operationId: `${method.toLowerCase()}${path.replace(/\/api|[{}]/g, '').replace(/[/-](\w)/g, (_, c: string) => c.toUpperCase())}`,
      ...(parameters.length ? { parameters } : {}),
      ...(op.body
        ? {
            requestBody: {
              required: true,
              content: { 'application/json': { schema: ref(op.body, 'input') } },
            },
          }
        : {}),
      ...(op.auth ? { security: [{ [op.auth]: [] }] } : {}),
      responses,
    }
  }
  const componentSchemas: Record<string, unknown> = {}
  for (const [name, s] of Object.entries(schemas)) componentSchemas[name] = json(s, ioOf(s))
  return {
    openapi: '3.1.0',
    info: {
      title: 'Doodle Duel API',
      version: '1.0.0',
      description:
        'REST API of Doodle Duel. Live game traffic goes over the WebSocket `/_ws?code={code}&as=host|participant`; ' +
        'its messages are described as `WsClientMessage` and `WsServerMessage`. Errors are JSON ' +
        '`{ statusCode, message, data?: { code?, issues? } }`.',
    },
    servers: [{ url: serverUrl }],
    tags: ['Rooms', 'Avatars', 'Gallery', 'Accounts', 'Theme packs', 'System'].map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: {
        session: {
          type: 'apiKey',
          in: 'cookie',
          name: 'dd-session',
          description: 'Sealed account session cookie',
        },
        host: { type: 'apiKey', in: 'cookie', name: 'dd_host_{code}', description: 'Host token of one room' },
        participant: {
          type: 'apiKey',
          in: 'cookie',
          name: 'dd_p_{code}',
          description: 'Participant token of one room',
        },
      },
      responses: Object.fromEntries(
        Object.entries(ERROR_TEXT).map(([code, description]) => [
          `E${code}`,
          {
            description,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['statusCode', 'message'],
                  properties: {
                    statusCode: { type: 'integer' },
                    message: { type: 'string' },
                    data: { type: 'object' },
                  },
                },
              },
            },
          },
        ]),
      ),
      schemas: componentSchemas,
    },
  }
}
