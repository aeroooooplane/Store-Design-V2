import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const url = 'http://127.0.0.1:5278'
const api = '/api/v1/'
const get = async (p) => {
  const r = await fetch(url + p)
  assert.equal(r.status, 200, p + ' ' + r.status)
  return r
}
const json = async (p) => (await get(api + p)).json()
const data = async (file) =>
  JSON.parse(await readFile(new URL('../../resources/' + file, import.meta.url), 'utf8'))
const seed = await data('seed/history.json')
const manifest = (await data('cases/published.json')).assets
const idx = Object.keys(manifest).find((id) => manifest[id].suffix === 'json')
const cases = await json('files/' + idx)
assert.equal(cases.cases.length, 559)
assert.equal(cases.pendingCases.length, 5)
const plans = new Set(cases.cases.map((c) => c.plan.fileId))
assert.equal(plans.size, 559)
for (const u of seed.plan_uploads) assert(plans.has(u.file_id))
const history = []
for (let page = 1; page <= 6; page++) {
  const list = await json('projects?status=history&pageSize=100&page=' + page)
  history.push(...list.items)
}
assert.deepEqual(new Set(history.map((x) => x.id)), new Set(seed.projects.map((x) => x.id)))
for (const status of ['active', 'deleted'])
  assert.equal((await json('projects?status=' + status)).total, 0)
const confirmed = await json('projects/history/confirmations')
console.log('history', history.length, 'confirmed', confirmed.length)
for (const u of seed.plan_uploads.filter((_, i) => i % 55 === 0)) {
  const uploads = await json('projects/' + u.project_id + '/uploads')
  assert.equal(uploads[0].fileId, u.file_id)
  assert.equal(uploads[0].id, u.id)
  const r = await get(api + 'files/' + u.file_id)
  assert.match(r.headers.get('content-type'), /image\/png/)
  assert.equal(
    createHash('sha256')
      .update(Buffer.from(await r.arrayBuffer()))
      .digest('hex'),
    manifest[u.file_id].sha256,
  )
}
for (const e of seed.audit_events.filter((_, i) => i % 70 === 0)) {
  const r = await json('projects/' + e.detail.projectId + '/nodes/' + e.entity_id + '/reviews')
  assert(r.records.some((x) => x.id === e.id))
  if (e.detail.paper) assert(r.uploads.some((x) => x.id === e.detail.paper.uploadId))
}
const assets = (await json('assets')).items
const glbs = new Map()
for (const a of assets) {
  assert(!a.whiteGlb)
  if (a.glb) assert.equal(a.glb.fileId, a.finishGlb.fileId)
  for (const f of [a.finishGlb, a.otherMarketGlb]) if (f) glbs.set(f.fileId, f)
}
assert.equal(glbs.size, 101)
for (const f of glbs.values()) {
  const b = Buffer.from(await (await get(f.url)).arrayBuffer())
  assert.equal(b.toString('ascii', 0, 4), 'glTF')
  assert.equal(createHash('sha256').update(b).digest('hex'), f.sha256)
}
const display = await json('display-bodies')
assert.equal(display.bodies.length, 5)
for (const x of display.bodies)
  assert.equal(Buffer.from(await (await get(x.url)).arrayBuffer()).toString('ascii', 0, 4), 'glTF')
const rules = await json('display-rules/current')
assert(rules.photos.length)
for (const item of rules.photos.slice(0, 3)) await (await get(item.url)).arrayBuffer()
for (const direction of ['portrait', 'landscape'])
  assert.match(
    (await get('/screen-loops/' + direction + '.mp4')).headers.get('content-type'),
    /video\/mp4/,
  )
const pictures = Object.keys(manifest).filter((k) => manifest[k].suffix === 'jpg')
assert.equal(pictures.length, 1122)
for (const id of pictures.filter((_, i) => i % 120 === 0))
  assert.match((await get(api + 'files/' + id)).headers.get('content-type'), /image\/jpeg/)
console.log(
  'OK assets',
  assets.length,
  'material and market GLBs',
  glbs.size,
  'display',
  display.bodies.length,
  'photos',
  rules.photos.length,
  'plans',
  plans.size,
  'renders',
  pictures.length,
)
