import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as fsP from 'fs/promises'
import * as os from 'os'
import * as path from 'path'
import type { FastifyInstance } from 'fastify'
import { buildServer, type BuiltServer } from './app'
import { loadConfig, type WebConfig } from './config'
import { CSP_ENFORCED, DRAWIO_EDITOR_CSP, INFO_PAGE_CSP, cspForPath, serializeCsp } from '../shared/csp'

let base: string
let server: BuiltServer
let app: FastifyInstance
let cookie = ''
let csrf = ''

function config(dataDir: string): WebConfig {
  return {
    port: 0, host: '127.0.0.1', dataDir, staticDir: null, resourcesDir: dataDir,
    sessionSecret: 'test-secret-0123456789-0123456789', sessionHours: 1, idleMinutes: 30, maxUploadMb: 1, maxActiveUsers: 50, print: false,
    secureCookies: false, gitHosts: ['git.example.org'], gitAllowHttp: false,
    auth: { mode: 'dev', login: 'alice', name: 'Alice', email: 'alice@example.org', remote: 'https://git.example.org', token: 'tok-secret' },
    machineConfig: { defaultServer: 'https://git.example.org', hideGithub: true },
  }
}

async function rpc(channel: string, args: unknown[], opts: { csrf?: string | null; cookie?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', cookie: opts.cookie ?? cookie }
  const token = opts.csrf === undefined ? csrf : opts.csrf
  if (token !== null) headers['x-polenta-csrf'] = token
  return app.inject({ method: 'POST', url: `/rpc/${channel}`, headers, payload: { args } })
}

beforeAll(async () => {
  process.env['POLENTA_WEB_LOG_LEVEL'] = 'silent'
  base = await fsP.mkdtemp(path.join(os.tmpdir(), 'polenta-web-'))
  server = await buildServer(config(base), '9.9.9')
  app = server.app
  const login = await app.inject({ method: 'GET', url: '/auth/login' })
  expect(login.statusCode).toBe(302)
  const cookies = login.cookies as Array<{ name: string; value: string }>
  cookie = cookies.map(c => `${c.name}=${c.value}`).join('; ')
  csrf = cookies.find(c => c.name === 'polenta_csrf')!.value
})

afterAll(async () => {
  await app.close()
  await fsP.rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

describe('session et RPC', () => {
  it('cookie de session HttpOnly, jeton forge jamais exposé (AC 1)', async () => {
    const login = await app.inject({ method: 'GET', url: '/auth/login' })
    const sid = (login.cookies as Array<{ name: string; httpOnly?: boolean; value: string }>).find(c => c.name === 'polenta_sid')!
    expect(sid.httpOnly).toBe(true)
    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { cookie } })
    expect(me.json()).toMatchObject({ login: 'alice', name: 'Alice' })
    expect(me.body).not.toContain('tok-secret')
    const accounts = await fsP.readFile(path.join(base, 'users', 'alice', 'userData', 'auth.json'), 'utf-8')
    expect(accounts).not.toContain('tok-secret')
  })

  it('appel nominal', async () => {
    const res = await rpc('web:workspaces-root', [])
    expect(res.statusCode).toBe(200)
    expect(res.json().value).toBe(path.join(base, 'users', 'alice', 'workspaces'))
    expect((await rpc('app:get-version', [])).json().value).toBe('9.9.9')
    // GH302 — sans vérification des releases (tests) : version servie, rien de disponible.
    expect((await rpc('web:update-state', [])).json().value).toEqual({ status: 'idle', currentVersion: '9.9.9' })
  })

  it('channels masqués, desktop-only ou inconnus → 404 (S2-13)', async () => {
    for (const ch of ['auth:get-token', 'dialog:pick-folder', 'update:install', 'export:open-file', 'nope:x']) {
      expect((await rpc(ch, ['https://git.example.org'])).statusCode).toBe(404)
    }
  })

  it('sans session → 401, sans CSRF ou CSRF erroné → 403 (S2-14)', async () => {
    expect((await rpc('web:workspaces-root', [], { cookie: '' })).statusCode).toBe(401)
    expect((await rpc('web:workspaces-root', [], { csrf: null })).statusCode).toBe(403)
    expect((await rpc('web:workspaces-root', [], { csrf: 'faux' })).statusCode).toBe(403)
  })

  it('chemin hors de l\'espace → 403 sans appel du handler (AC 5)', async () => {
    const res = await rpc('web:delete-workspace', [path.join(base, 'users', 'bob', 'workspaces', 'x'), true])
    expect(res.statusCode).toBe(403)
  })

  it('erreur métier : message seul, sans pile (S2-15)', async () => {
    const outside = path.join(base, 'users', 'alice', 'workspaces')
    const res = await rpc('web:delete-workspace', [outside])
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.ok).toBe(false)
    expect(typeof body.error.message).toBe('string')
    expect(JSON.stringify(body)).not.toMatch(/\bat .+:\d+:\d+/)
  })

  it('arguments undefined restaurés (paramètres par défaut), null conservé', async () => {
    const rt = await server.pool.get('alice')
    const original = rt.handlers.get('web:workspaces-root')!
    rt.handlers.set('web:workspaces-root', (_e, a: unknown, b: unknown) => [a === undefined, b === null])
    try {
      const res = await app.inject({
        method: 'POST', url: '/rpc/web:workspaces-root',
        headers: { 'content-type': 'application/json', cookie, 'x-polenta-csrf': csrf },
        payload: { args: [null, null], undefinedArgs: [0] },
      })
      expect(res.json().value).toEqual([true, true])
    } finally {
      rt.handlers.set('web:workspaces-root', original)
    }
  })

  it('nouveau dossier de projet puis liste « Mes projets »', async () => {
    const dir = (await rpc('web:new-workspace-dir', ['Mon Projet é'])).json().value as string
    expect(path.dirname(dir)).toBe(path.join(base, 'users', 'alice', 'workspaces'))
    expect(path.basename(dir)).toBe('Mon-Projet-e')
    const dir2 = (await rpc('web:new-workspace-dir', ['Mon Projet é'])).json().value as string
    expect(dir2).not.toBe(dir)
    expect((await rpc('web:list-workspaces', [])).json().value).toEqual([]) // dossiers vides : pas des workspaces
    expect((await rpc('web:delete-workspace', [dir, true])).json().value).toEqual({ status: 'deleted' })
  })
})

describe('upload et download', () => {
  async function upload(name: string, content: Buffer) {
    const boundary = '----polenta'
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
      content,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ])
    return app.inject({
      method: 'POST', url: '/upload', payload: body,
      headers: { cookie, 'x-polenta-csrf': csrf, 'content-type': `multipart/form-data; boundary=${boundary}` },
    })
  }

  it('upload accepté puis import d\'image dans un repo de l\'utilisateur', async () => {
    const res = await upload('logo.png', Buffer.from('png'))
    expect(res.statusCode).toBe(200)
    const { uploadId, fileName } = res.json().value
    expect(fileName).toBe('logo.png')
    const repo = path.join(base, 'users', 'alice', 'workspaces', 'p', 'repo')
    await fsP.mkdir(repo, { recursive: true })
    const imported = (await rpc('web:image-import', [repo, uploadId])).json().value
    expect(imported).toEqual({ status: 'ok', path: 'images/logo.png', copied: true })
  })

  it('extension refusée → 415, trop gros → 413 (S2-16)', async () => {
    expect((await upload('script.exe', Buffer.from('x'))).statusCode).toBe(415)
    expect((await upload('big.png', Buffer.alloc(1024 * 1024 + 10))).statusCode).toBe(413)
  })

  it('upload sans CSRF → 403', async () => {
    const res = await app.inject({
      method: 'POST', url: '/upload', payload: '--b\r\n\r\n--b--\r\n',
      headers: { cookie, 'content-type': 'multipart/form-data; boundary=b' },
    })
    expect(res.statusCode).toBe(403)
  })

  it('download à usage unique, réservé à son utilisateur (S2-17)', async () => {
    const rt = await server.pool.get('alice')
    const target = await rt.downloads.create('rapport été.xlsx')
    await fsP.writeFile(target.filePath, 'data')
    const res = await app.inject({ method: 'GET', url: `/download/${target.id}`, headers: { cookie } })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-disposition']).toContain("filename*=UTF-8''rapport%20%C3%A9t%C3%A9.xlsx")
    const quoted = await rt.downloads.create("Matrice d'exigences (v2).xlsx")
    await fsP.writeFile(quoted.filePath, 'x')
    const res2 = await app.inject({ method: 'GET', url: `/download/${quoted.id}`, headers: { cookie } })
    expect(res2.headers['content-disposition']).toContain("filename*=UTF-8''Matrice%20d%27exigences%20%28v2%29.xlsx")
    expect(res.body).toBe('data')
    await new Promise(r => setTimeout(r, 50))
    expect((await app.inject({ method: 'GET', url: `/download/${target.id}`, headers: { cookie } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: `/download/${target.id}` })).statusCode).toBe(401)
  })
})

describe('historique des champs (GH77)', () => {
  it('W16 — une écriture via le client web signe l\'historique du login de la session', async () => {
    const repo = path.join(base, 'users', 'alice', 'workspaces', 'gh77', 'repo')
    await fsP.mkdir(path.join(repo, '.polenta'), { recursive: true })
    await fsP.writeFile(path.join(repo, '.polenta', 'schema.yaml'), [
      'version: 1',
      'nodes:',
      '  - name: root',
      '    objectTypes:',
      '      - { name: exigence, prefix: SYS, category: requirement, fields: [] }',
      'linkTypes: []',
    ].join('\n'))
    const res = await rpc('requirements:create', [repo, { objectTypeRef: 'root::exigence', title: 'R' }])
    expect(res.statusCode).toBe(200)
    const id = res.json().value.id as string
    const file = await fsP.readFile(path.join(repo, 'requirements', `${id}.yaml`), 'utf-8')
    expect(file).toMatch(/by: alice/)
  })
})

describe('configuration', () => {
  it('mode dev refusé en production (S2-19)', () => {
    const saved = { ...process.env }
    process.env['NODE_ENV'] = 'production'
    process.env['POLENTA_WEB_DEV_LOGIN'] = 'alice'
    try {
      expect(() => loadConfig(base)).toThrow(/production/)
    } finally {
      process.env = saved
    }
  })
})

describe('GH88 — Content-Security-Policy', () => {
  let staticBase: string
  let staticServer: BuiltServer

  beforeAll(async () => {
    staticBase = await fsP.mkdtemp(path.join(os.tmpdir(), 'polenta-web-csp-'))
    const web = path.join(staticBase, 'web')
    await fsP.mkdir(path.join(web, 'assets'), { recursive: true })
    await fsP.mkdir(path.join(web, 'drawio-editor'), { recursive: true })
    await fsP.writeFile(path.join(web, 'web.html'), '<!doctype html><title>x</title>')
    await fsP.writeFile(path.join(web, 'assets', 'index-abc.js'), 'export {}')
    await fsP.writeFile(path.join(web, 'drawio-editor', 'index.html'), '<!doctype html><title>draw.io</title>')
    staticServer = await buildServer({ ...config(path.join(staticBase, 'data')), staticDir: web }, '9.9.9')
  })

  afterAll(async () => {
    await staticServer.app.close()
    await fsP.rm(staticBase, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })

  it('U8/AC1 — page, fallback SPA, asset et API : politique de l’application', async () => {
    const { name, value } = cspForPath('/', CSP_ENFORCED)
    for (const url of ['/', '/dashboard?x=1', '/assets/index-abc.js', '/healthz']) {
      const res = await staticServer.app.inject({ method: 'GET', url })
      expect(res.statusCode, url).toBe(200)
      expect(res.headers[name.toLowerCase()], url).toBe(value)
      expect(value).toContain("script-src 'self';")
      expect(value).not.toContain('unsafe-eval')
    }
  })

  it('U8/AC7 — éditeur draw.io : sa propre politique', async () => {
    const res = await staticServer.app.inject({ method: 'GET', url: '/drawio-editor/index.html?embed=1' })
    expect(res.statusCode).toBe(200)
    const { name } = cspForPath('/', CSP_ENFORCED)
    expect(res.headers[name.toLowerCase()]).toBe(serializeCsp(DRAWIO_EDITOR_CSP))
  })

  it('U9/AC12 — page d’information : politique dédiée, appliquée, non réécrite', async () => {
    const res = await staticServer.app.inject({ method: 'GET', url: '/auth/logged-out' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('text/html')
    expect(res.headers['content-security-policy']).toBe(serializeCsp(INFO_PAGE_CSP))
    expect(res.headers['content-security-policy-report-only']).toBeUndefined()
  })
})
