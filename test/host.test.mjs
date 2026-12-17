import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, temporaryWorkspaceRoot, WORKSPACE_TITLE } from '../index.js'

const sandbox = await mkdtemp(join(tmpdir(), 'dsh-temporary-sessions-host-'))
const previousHome = process.env.DSH_HOME
process.env.DSH_HOME = sandbox

function createHarness(options = {}) {
  const calls = { resolve: [], create: [] }
  let existing = options.existing
  const harness = {
    calls,
    ctx: {
      workspaceRegistry: {
        async resolveByPath(path) {
          calls.resolve.push(path)
          if (options.resolveError) throw options.resolveError
          return existing
        },
        async create(path, title) {
          calls.create.push({ path, title })
          if (options.createError) throw options.createError
          existing = { id: `workspace-${calls.create.length}`, path, title }
          return existing
        },
      },
    },
  }
  return harness
}

try {
  {
    const harness = createHarness()
    await apply(harness.ctx)
    const root = temporaryWorkspaceRoot()
    assert.equal(root, join(sandbox, 'tmp', 'temporary-chat'))
    assert.equal(await realpath(root), await realpath(join(sandbox, 'tmp', 'temporary-chat')))
    assert.equal((await stat(root)).isDirectory(), true)
    assert.deepEqual(await readdir(root), [])
    assert.deepEqual(harness.calls.resolve, [root])
    assert.deepEqual(harness.calls.create, [{ path: root, title: WORKSPACE_TITLE }])
    assert.equal(WORKSPACE_TITLE, '临时会话')
  }

  {
    const root = temporaryWorkspaceRoot()
    const existing = { id: 'workspace-existing', path: root, title: '我的草稿' }
    const harness = createHarness({ existing })
    await apply(harness.ctx)
    assert.deepEqual(harness.calls.resolve, [root])
    assert.deepEqual(harness.calls.create, [])
  }

  {
    const harness = createHarness()
    await apply(harness.ctx)
    await apply(harness.ctx)
    assert.equal(harness.calls.resolve.length, 2)
    assert.equal(harness.calls.create.length, 1)
    assert.equal(harness.calls.create[0].title, WORKSPACE_TITLE)
  }

  {
    const failure = new Error('registry unavailable')
    const harness = createHarness({ createError: failure })
    await assert.rejects(apply(harness.ctx), (error) => error === failure)
    assert.equal(harness.calls.create.length, 1)
    assert.equal((await stat(temporaryWorkspaceRoot())).isDirectory(), true)
  }

  {
    const failure = new Error('realpath failed')
    const harness = createHarness({ resolveError: failure })
    await assert.rejects(apply(harness.ctx), (error) => error === failure)
    assert.deepEqual(harness.calls.create, [])
  }

  {
    const blocked = join(sandbox, 'blocked-home')
    await mkdir(blocked, { recursive: true })
    await writeFile(join(blocked, 'tmp'), 'occupied')
    process.env.DSH_HOME = blocked
    const harness = createHarness()
    await assert.rejects(apply(harness.ctx), /failed to prepare scratch directory/)
    assert.deepEqual(harness.calls.resolve, [])
    assert.deepEqual(harness.calls.create, [])
    process.env.DSH_HOME = sandbox
  }

  console.log('PASS host provisioning: create, reuse, idempotence, title/order preservation, and failure propagation')
} finally {
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  await rm(sandbox, { recursive: true, force: true })
}
