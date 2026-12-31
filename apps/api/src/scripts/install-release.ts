import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { eq, sql } from 'drizzle-orm'
import { schema, REPOSITORY_ROOT, type Database } from '@store/database'
import { resolveStoredFile, sha256File } from '../lib/storage.ts'

type Row = Record<string, unknown>
type Records = Record<string, Row[]>
const order = [
  'stored_files',
  'assets',
  'display_rule_sets',
  'projects',
  'design_nodes',
  'project_drafts',
  'node_edit_history',
  'node_cameras',
  'plan_uploads',
  'audit_events',
]
const marker = 'workbench-v2-history-20261231'
export async function releaseCatalog(resource: string, includeProjects: boolean) {
  const lock = JSON.parse(
    await readFile(path.join(REPOSITORY_ROOT, 'resources.lock.json'), 'utf8'),
  ) as { files: Record<string, string> }
  async function load(key: string): Promise<Records> {
    const { file } = await resolveStoredFile({ resource, storage: resource }, 'resource', key)
    if ((await sha256File(file)) !== lock.files[key]) throw Error('资源版本不一致 ' + key)
    return JSON.parse(await readFile(file, 'utf8')) as Records
  }
  const catalog = await load('catalog/assets.json')
  const data = includeProjects ? await load('seed/history.json') : {}
  const seed: Records = {
    ...catalog,
    ...data,
    stored_files: [...(catalog.stored_files ?? []), ...(data.stored_files ?? [])],
  }
  if (
    includeProjects &&
    (seed.projects?.length !== 559 ||
      seed.projects.some((r) => r.is_historical !== true || r.deleted_at !== null) ||
      new Set(seed.plan_uploads?.map((r) => r.file_id)).size !== 559)
  )
    throw Error('历史项目清单不完整')
  const ids = new Set(seed.stored_files?.map((r) => r.id))
  if (
    seed.assets?.filter((r) => r.finish_glb_file_id).length !== 85 ||
    seed.assets.some(
      (r) =>
        r.white_glb_file_id ||
        r.glb_file_id !== r.finish_glb_file_id ||
        (r.finish_glb_file_id && !ids.has(r.finish_glb_file_id)),
    )
  )
    throw Error('材质目录异常')
  for (const row of seed.stored_files ?? []) {
    const key = String(row.storage_key)
    if (
      row.root !== 'resource' ||
      row.sha256 !== lock.files[key] ||
      /(^|\/)(model|white)\.glb$/.test(key)
    )
      throw Error('资源引用不一致 ' + key)
  }
  for (const [key, hash] of Object.entries(lock.files)) {
    if (!includeProjects && (key.startsWith('cases/') || key.startsWith('seed/'))) continue
    const { file } = await resolveStoredFile({ resource, storage: resource }, 'resource', key)
    if ((await sha256File(file)) !== hash) throw Error('资源校验失败 ' + key)
  }
  return seed
}

export async function installRelease(db: Database, resource: string, includeProjects = true) {
  if (
    includeProjects &&
    (
      await db
        .select({ id: schema.auditEvents.id })
        .from(schema.auditEvents)
        .where(eq(schema.auditEvents.entity, marker))
        .limit(1)
    ).length
  )
    return null
  const seed = await releaseCatalog(resource, includeProjects)
  await db.transaction(async (tx) => {
    const counts = {
      projects: (await tx.select({ id: schema.projects.id }).from(schema.projects).limit(1)).length,
      assets: (await tx.select({ id: schema.assets.id }).from(schema.assets).limit(1)).length,
    }
    if (includeProjects && Number(counts.projects))
      throw Error('已有用户项目，禁止覆盖。请在独立空库导入历史数据。')
    if (Number(counts.assets)) throw Error('已有模型，请用独立空库安装完整发行包')
    for (const table of order) {
      const rows = seed[table]
      if (!rows?.length) continue
      const cols = Object.keys(rows[0]!).filter((k) => k !== 'seq')
      if (cols.some((k) => !/^[_a-z0-9]+$/.test(k))) throw Error('无效列名')
      const fields = sql.join(
        cols.map((k) => sql.identifier(k)),
        sql.raw(','),
      )
      const name = sql.identifier(table)
      for (let i = 0; i < rows.length; i += 80) {
        const batch = JSON.stringify(rows.slice(i, i + 80))
        await tx.execute(
          sql`insert into ${name} (${fields}) select ${fields} from json_populate_recordset(null::${name},${batch}::json)`,
        )
      }
    }
    if (includeProjects)
      await tx.execute(
        sql`insert into audit_events (entity,entity_id,action,actor_kind,request_id) values (${marker},'initial','installed','system','v2-bootstrap')`,
      )
  })
  return seed
}
