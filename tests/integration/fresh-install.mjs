import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { createDatabase, REPOSITORY_ROOT } from '../../database/src/index.ts'
import { installRelease } from '../../apps/api/src/scripts/install-release.ts'
import { buildApp } from '../../apps/api/src/app.ts'
import { loadConfig } from '../../apps/api/src/config/env.ts'
import path from 'node:path'
const root = path.join(REPOSITORY_ROOT, 'resources')
const seed = JSON.parse(await readFile(path.join(root, 'seed/history.json'), 'utf8'))
const db = createDatabase('pglite://memory')
let app
try {
  await db.migrate()
  await installRelease(db.db, root)
  assert.equal(await installRelease(db.db, root), null)
  for (const table of [
    'projects',
    'design_nodes',
    'project_drafts',
    'node_edit_history',
    'node_cameras',
    'plan_uploads',
    'audit_events',
  ]) {
    const { rows } = await db.db.execute(
      'select row_to_json(t)::text as doc from ' +
        table +
        ' t' +
        (table === 'audit_events' ? " where entity='history-review'" : ''),
    )
    assert.equal(rows.length, seed[table].length, table)
    const got = rows.map((row) => JSON.parse(row.doc))
    const normalize = (row) => {
      delete row.seq
      for (const k of Object.keys(row))
        if (k.endsWith('_at') && row[k]) row[k] = new Date(row[k]).toISOString()
      return row
    }
    const key = (row) => row.id ?? row.project_id + '-' + row.base_node_id
    const expected = new Map(seed[table].map((row) => [key(row), normalize(row)]))
    assert.equal(expected.size, rows.length, table)
    assert.equal(new Set(got.map(key)).size, rows.length, table)
    for (const row of got)
      assert.deepEqual(normalize(row), expected.get(key(row)), table + ' data mismatch')
    console.log(table, rows.length)
  }
  app = await buildApp({
    db: db.db,
    config: loadConfig({
      NODE_ENV: 'test',
      RESOURCE_ROOT: root,
      LOG_LEVEL: 'silent',
      RATE_LIMIT_MAX: '5000',
    }),
  })
  const get = async (url) => {
    const r = await app.inject({ url: '/api/v1/' + url })
    assert.equal(r.statusCode, 200, 'HTTP ' + r.statusCode + ' ' + url.split('/').at(-1))
    return r.json()
  }
  let checks = 0
  for (const u of seed.plan_uploads) {
    const rows = await get('projects/' + u.project_id + '/uploads')
    assert.equal(rows.length, 1)
    assert.equal(rows[0].fileId, u.file_id)
    const nodes = await get('projects/' + u.project_id + '/nodes')
    assert(nodes)
    checks++
  }
  console.log('project API and upload links', checks)
  console.log('confirmations', (await get('projects/history/confirmations')).length)
} finally {
  await app?.close()
  await db.close()
}
