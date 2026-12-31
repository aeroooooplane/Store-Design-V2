import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { realpathSync, existsSync, mkdirSync } from 'node:fs'
import { createServer as probe } from 'node:net'

const root = fileURLToPath(new URL('../../', import.meta.url))
const web = join(root, 'apps/web')
const api = 'http://127.0.0.1:3078'
const url = 'http://127.0.0.1:5278'
let app,
  database,
  server,
  closing = false,
  ready = false
const check = process.argv.includes('--check')
let stage = '启动环境'
const stop = async (exitCode = 0) => {
  if (closing) return
  closing = true
  for (const item of [server, app, database]) {
    try {
      await item?.close()
    } catch {
      exitCode = 1
    }
  }
  process.exit(exitCode)
}
let requested = false
function requestStop() {
  requested = true
  if (ready) void stop()
}
if (!check) {
  process.stdin.setEncoding('utf8')
  process.stdin.on('end', requestStop)
  process.stdin.on('data', (text) => {
    if (text.includes('stop')) requestStop()
  })
  process.stdin.resume()
}
process.on('SIGINT', requestStop)
process.on('SIGTERM', requestStop)
function free(port) {
  return new Promise((resolve, reject) => {
    const s = probe()
    s.once('error', reject)
    s.listen(port, '127.0.0.1', () => s.close(resolve))
  })
}
try {
  if (Number(process.versions.node.split('.')[0]) < 24) throw Error('请安装 Node.js 24 或更新版本')
  stage = '检查本地端口'
  await free(3078)
  await free(5278)
  stage = '检查 V2 目录'
  for (const dir of [
    'data',
    'data/pglite',
    'data/files',
    'data/archive',
    'data/private-ai',
    'resources',
  ]) {
    const folder = join(root, dir)
    if (dir.startsWith('data')) mkdirSync(folder, { recursive: true })
    if (existsSync(folder) && realpathSync.native(folder) !== join(realpathSync.native(root), dir))
      throw Error('V2 数据目录不能连接其他工作台')
  }
  stage = '加载依赖'
  const requireWeb = createRequire(join(web, 'package.json'))
  const { createServer } = await import(pathToFileURL(requireWeb.resolve('vite')))
  const { createDatabase } = await import('../../database/src/index.ts')
  const { buildApp } = await import('../../apps/api/src/app.ts')
  const { loadConfig } = await import('../../apps/api/src/config/env.ts')
  const config = loadConfig({
    API_PORT: '3078',
    WEB_ORIGIN: url,
    LOG_LEVEL: 'warn',
    DATABASE_URL: 'pglite://./data/pglite',
    STORAGE_ROOT: './data/files',
    ARCHIVE_ROOT: './data/archive',
    RESOURCE_ROOT: './resources',
  })
  stage = '初始化 V2 数据库'
  database = createDatabase(config.databaseUrl)
  await database.migrate()
  stage = '导入 V2 材质目录及历史案例'
  const { installRelease } = await import('../../apps/api/src/scripts/install-release.ts')
  await installRelease(database.db, config.resourceRoot)
  stage = '启动接口'
  app = await buildApp({ config, db: database.db })
  await app.listen({ host: '127.0.0.1', port: 3078 })
  stage = '启动网页'
  process.env.API_PORT = '3078'
  process.chdir(web)
  server = await createServer({
    root: web,
    logLevel: 'error',
    server: { open: false, strictPort: true, port: 5278, host: '127.0.0.1' },
  })
  await server.listen()
  stage = '检查网页和接口'
  for (const origin of [api, url]) {
    const h = await fetch(origin + '/api/v1/health', { signal: AbortSignal.timeout(15000) })
    const body = await h.json()
    if (!h.ok || body.database !== 'ok' || body.status !== 'ok') throw Error('服务未就绪')
  }
  for (const route of ['/', '/src/main.tsx', '/api/v1/projects?status=active&page=1&pageSize=1']) {
    const response = await fetch(url + route, { signal: AbortSignal.timeout(30000) })
    const text = await response.text()
    if (!response.ok || (route === '/' && !text.includes('id="root"')))
      throw Error('入口异常 ' + route)
  }
  ready = true
  console.log('V2_READY')
  if (check || requested) await stop()
} catch (error) {
  console.error(
    'V2_ERROR ' + stage + ' ' + (error.code ?? '') + ' ' + String(error.message).slice(0, 230),
  )
  await stop(1)
}
