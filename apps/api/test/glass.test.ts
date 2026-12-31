import { expect, it } from 'vitest'
import { createProject, createSpace } from './fixtures.ts'
import { createTestApp } from './helpers.ts'

it('旧空间增加玻璃墙，保存后重新请求仍保留两段和原门洞', async () => {
  const t = await createTestApp()
  try {
    const project = await createProject(t, { name: '隔离玻璃测试', shopType: 'side_hall' })
    const node = await createSpace(t, project.id, {
      schemaVersion: 1,
      shopType: 'side_hall',
      height: 3.2,
      boundary: [
        [0, 0],
        [6.94, 0],
        [6.94, 4.627],
        [0, 4.627],
      ],
      entrances: [{ kind: 'main', a: [0.431, 0], b: [1.242, 0] }],
    })
    expect(node.space).not.toHaveProperty('glassEdges')
    const url = '/api/v1/nodes/' + node.id
    const glassEdges = [
      { a: [0.39, 0], b: [0.431, 0] },
      { a: [1.242, 0], b: [4.902, 0] },
    ]
    const patch = await t.app.inject({
      method: 'PATCH',
      url: url + '/space',
      payload: { space: { ...node.space, glassEdges }, previousSpace: node.space },
    })
    expect(patch.statusCode).toBe(200)
    expect((await t.app.inject(url)).json().space).toMatchObject({
      glassEdges,
      openEdges: [],
      entrances: node.space!.entrances,
    })
  } finally {
    await t.close()
  }
})
