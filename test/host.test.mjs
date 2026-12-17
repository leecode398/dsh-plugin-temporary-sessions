import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import {
  apply,
  inject,
  isWorkspaceOrderChange,
  name,
  pinTemporaryWorkspaceFirst,
  sessionDirectoryName,
  SESSION_DIRECTORIES_NAME,
  temporarySessionRoot,
  temporarySessionsRoot,
  temporaryWorkspaceRoot,
  WORKSPACE_TITLE,
} from '../index.js'

const sandbox = await mkdtemp(join(tmpdir(), 'dsh-temporary-sessions-host-'))
const previousHome = process.env.DSH_HOME
process.env.DSH_HOME = sandbox

const idsOf = (workspaces) => workspaces.map((workspace) => workspace.id)
const nextTurn = () => new Promise((resolve) => setImmediate(resolve))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(predicate, label = 'condition') {
  const deadline = Date.now() + 2000
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`)
    await sleep(2)
  }
}

function virtualWorkspace(id, overrides = {}) {
  return { id, path: overrides.path ?? join(sandbox, 'virtual-workspaces', id), title: overrides.title ?? id }
}

function createHarness(options = {}) {
  const calls = { resolve: [], create: [], set: [], get: [], insertBefore: [], list: 0 }
  const listeners = new Map()
  const disposers = []
  const directories = new Map()
  const warnings = []
  const state = { workspaces: [...(options.workspaces ?? [])], failNextInsert: undefined }
  let autoId = 0

  const removeListener = (event, handler) => {
    const handlers = listeners.get(event)
    if (handlers === undefined) return
    const index = handlers.indexOf(handler)
    if (index >= 0) handlers.splice(index, 1)
  }

  // Mirrors Cordis' synchronous emit: listeners are started inline and their
  // returned promises are not awaited by the emitter.
  const emit = (event, payload) => {
    for (const handler of [...(listeners.get(event) ?? [])]) {
      const result = handler(payload)
      if (result !== null && typeof result === 'object' && typeof result.then === 'function') {
        void Promise.resolve(result).catch(() => {})
      }
    }
  }

  // Real domain writes emit domain/changed after durability but before the
  // workspace registry publishes its new in-memory order; reproduce that here.
  const commitOrder = (nextWorkspaces) => {
    emit('domain/changed', {
      domain: 'workspace',
      table: '',
      key: '',
      operation: 'put',
      value: {
        initialized: true,
        workspaceIds: idsOf(nextWorkspaces),
        archivedSessionIds: [],
        pinnedSessionIds: [],
      },
    })
    state.workspaces = nextWorkspaces
    return idsOf(nextWorkspaces)
  }

  const registry = {
    async resolveByPath(path) {
      calls.resolve.push(path)
      if (options.resolveError) throw options.resolveError
      return state.workspaces.find((workspace) => workspace.path === path)
    },
    async create(path, title) {
      calls.create.push({ path, title })
      if (options.createError) throw options.createError
      const already = state.workspaces.find((workspace) => workspace.path === path)
      if (already !== undefined) return already
      const workspace = { id: `workspace-${++autoId}`, path, title }
      commitOrder([workspace, ...state.workspaces])
      return workspace
    },
    get(id) {
      return state.workspaces.find((workspace) => workspace.id === id)
    },
    list() {
      calls.list += 1
      return [...state.workspaces]
    },
    async insertBefore(id, beforeId) {
      calls.insertBefore.push({ id, beforeId })
      if (state.failNextInsert !== undefined) {
        const failure = state.failNextInsert
        state.failNextInsert = undefined
        throw failure
      }
      if (options.insertError) throw options.insertError
      const current = state.workspaces
      const own = current.find((workspace) => workspace.id === id)
      if (own === undefined) throw new Error(`cannot reorder unknown workspace '${id}'`)
      if (beforeId !== undefined && !current.some((workspace) => workspace.id === beforeId)) {
        throw new Error(`cannot reorder before unknown workspace '${beforeId}'`)
      }
      if (beforeId === id) return idsOf(current)
      const without = current.filter((workspace) => workspace.id !== id)
      const at = beforeId === undefined ? without.length : without.findIndex((workspace) => workspace.id === beforeId)
      const next = [...without.slice(0, at), own, ...without.slice(at)]
      if (idsOf(next).join('\0') === idsOf(current).join('\0')) return idsOf(current)
      return commitOrder(next)
    },
  }

  const ctx = {
    workspaceRegistry: registry,
    workingDirectory: {
      get(session) {
        calls.get.push(session.id)
        return directories.get(session.id) ?? session.header.cwd
      },
      async set(agent, path, signal) {
        calls.set.push({ agentId: agent.id, path, signal })
        if (options.setError) throw options.setError
        directories.set(agent.id, path)
        return path
      },
    },
    logger: { warn(message) { warnings.push(String(message)) }, info() {}, error() {} },
    on(event, handler) {
      const handlers = listeners.get(event) ?? []
      handlers.push(handler)
      listeners.set(event, handlers)
      return () => removeListener(event, handler)
    },
    effect(factory) {
      const dispose = factory()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose ?? (() => {})
    },
    async fire(event, payload) {
      for (const handler of [...(listeners.get(event) ?? [])]) await handler(payload)
    },
  }

  return {
    ctx,
    calls,
    listeners,
    directories,
    warnings,
    state,
    registry,
    emit,
    commitOrder,
    prependWorkspace(overrides) {
      const workspace = virtualWorkspace(overrides.id, overrides)
      commitOrder([workspace, ...state.workspaces])
      return workspace
    },
    async dispose() {
      for (const dispose of disposers.splice(0).reverse()) await dispose()
      listeners.clear()
    },
  }
}

function makeAgent(sessionId, options = {}) {
  const cwd = options.cwd ?? temporaryWorkspaceRoot()
  return {
    id: sessionId,
    session: {
      id: sessionId,
      header: { cwd, ...(options.origin === undefined ? {} : { origin: options.origin }) },
    },
  }
}

async function announce(harness, agent, options = {}) {
  await harness.ctx.fire('agent/created', {
    agent,
    source: options.source ?? 'startup',
    signal: options.signal ?? new AbortController().signal,
  })
}

const sessionsRoot = () => temporarySessionsRoot()
const expectedDirectory = (sessionId) => join(sandbox, 'tmp', SESSION_DIRECTORIES_NAME, sessionId)

try {
  // Public surface of the Host plugin.
  assert.equal(name, 'temporary-sessions')
  assert.deepEqual(inject, ['workspaceRegistry', 'workingDirectory'])
  assert.equal(WORKSPACE_TITLE, '临时会话')
  assert.equal(SESSION_DIRECTORIES_NAME, 'temporary-chat-sessions')

  // Provisioning: the shared Workspace still exists at its historical location.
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
    assert.equal(harness.listeners.get('agent/created')?.length, 1)
    assert.equal(harness.listeners.get('domain/changed')?.length, 1)
    assert.deepEqual(idsOf(harness.state.workspaces), ['workspace-1'])
    assert.deepEqual(harness.calls.insertBefore, [])
    assert.equal(harness.calls.set.length, 0)
  }

  // Existing registration is reused as-is, keeps its title, and is moved from
  // a non-first position to the head of the ordered Workspace list.
  {
    const root = temporaryWorkspaceRoot()
    const existing = { id: 'workspace-existing', path: root, title: '我的草稿' }
    const harness = createHarness({ workspaces: [virtualWorkspace('ws-alpha'), existing, virtualWorkspace('ws-beta')] })
    await apply(harness.ctx)
    assert.deepEqual(harness.calls.resolve, [root])
    assert.deepEqual(harness.calls.create, [])
    assert.deepEqual(harness.calls.insertBefore, [{ id: 'workspace-existing', beforeId: 'ws-alpha' }])
    assert.deepEqual(idsOf(harness.state.workspaces), ['workspace-existing', 'ws-alpha', 'ws-beta'])
    assert.equal(harness.state.workspaces[0].title, '我的草稿')
    assert.equal(harness.warnings.length, 0)
  }

  // Repeated activation creates the registration only once and stays top.
  {
    const harness = createHarness()
    await apply(harness.ctx)
    await apply(harness.ctx)
    assert.equal(harness.calls.resolve.length, 2)
    assert.equal(harness.calls.create.length, 1)
    assert.equal(harness.calls.create[0].title, WORKSPACE_TITLE)
    assert.deepEqual(idsOf(harness.state.workspaces), ['workspace-1'])
  }

  // Provisioning failures keep their existing semantics.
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

  // Pure order helper: already-first and missing Workspaces cause no write.
  {
    const ordered = createHarness({ workspaces: [virtualWorkspace('ws-temp', { path: temporaryWorkspaceRoot(), title: WORKSPACE_TITLE }), virtualWorkspace('ws-other')] })
    assert.equal(await pinTemporaryWorkspaceFirst(ordered.registry, 'ws-temp'), false)
    assert.deepEqual(ordered.calls.insertBefore, [])
    const missing = createHarness({ workspaces: [virtualWorkspace('ws-other')] })
    assert.equal(await pinTemporaryWorkspaceFirst(missing.registry, 'ws-temp'), false)
    assert.deepEqual(missing.calls.insertBefore, [])
    const empty = createHarness()
    assert.equal(await pinTemporaryWorkspaceFirst(empty.registry, 'ws-temp'), false)
  }

  // +---- Per-session directory isolation (0.3.0 behavior) ----

  const harness = createHarness()
  await apply(harness.ctx)
  const root = temporaryWorkspaceRoot()
  {
    const controller = new AbortController()
    const first = makeAgent('session-aaaa')
    await announce(harness, first, { signal: controller.signal })
    const second = makeAgent('session-bbbb')
    await announce(harness, second)

    const dirA = expectedDirectory('session-aaaa')
    const dirB = expectedDirectory('session-bbbb')
    assert.equal(harness.calls.set.length, 2)
    assert.deepEqual(harness.calls.set[0], { agentId: 'session-aaaa', path: dirA, signal: controller.signal })
    assert.equal(harness.calls.set[1].agentId, 'session-bbbb')
    assert.equal(harness.calls.set[1].path, dirB)
    assert.equal(harness.calls.set[1].signal instanceof AbortSignal, true)
    assert.equal(first.session.header.cwd, root)
    assert.equal(second.session.header.cwd, root)
    assert.equal(harness.directories.get('session-aaaa'), dirA)
    assert.equal(harness.directories.get('session-bbbb'), dirB)
    assert.notEqual(dirA.toLowerCase(), dirB.toLowerCase())
    assert.equal(relative(root, dirA).startsWith('..'), true)
    assert.equal(relative(root, dirB).startsWith('..'), true)
    assert.equal((await stat(dirA)).isDirectory(), true)
    assert.equal((await stat(dirB)).isDirectory(), true)
    assert.deepEqual(await readdir(dirA), [])
    assert.deepEqual(await readdir(dirB), [])
    assert.deepEqual(await readdir(root), [])
    assert.deepEqual((await readdir(sessionsRoot())).sort(), ['session-aaaa', 'session-bbbb'])
  }

  // A new Session in an ordinary project is never moved or even inspected.
  {
    const before = harness.calls.set.length
    const getsBefore = harness.calls.get.length
    await announce(harness, makeAgent('session-project', { cwd: join(sandbox, 'some-project') }))
    assert.equal(harness.calls.set.length, before)
    assert.equal(harness.calls.get.length, getsBefore)
    assert.equal(existsSync(expectedDirectory('session-project')), false)
  }

  // Legacy Sessions (already in the shared directory) resume untouched.
  {
    const before = harness.calls.set.length
    for (const source of ['resume', 'clear', 'compact']) {
      const legacy = makeAgent('session-legacy')
      await announce(harness, legacy, { source })
      assert.equal(legacy.session.header.cwd, root)
      assert.equal(harness.directories.has('session-legacy'), false)
      assert.equal(existsSync(expectedDirectory('session-legacy')), false)
    }
    assert.equal(harness.calls.set.length, before)
  }

  // Resuming an already allocated Session keeps its directory and writes nothing.
  {
    const before = harness.calls.set.length
    const getsBefore = harness.calls.get.length
    const resumed = makeAgent('session-aaaa')
    await announce(harness, resumed, { source: 'resume' })
    assert.equal(harness.calls.set.length, before)
    assert.equal(harness.calls.get.length, getsBefore)
    assert.equal(harness.directories.get('session-aaaa'), expectedDirectory('session-aaaa'))
  }

  // Startup announcement for a Session already working in its own directory is a no-op.
  {
    const before = harness.calls.set.length
    harness.directories.set('session-already', expectedDirectory('session-already'))
    await announce(harness, makeAgent('session-already'))
    assert.equal(harness.calls.set.length, before)
    assert.equal(harness.directories.get('session-already'), expectedDirectory('session-already'))
  }

  // A forked child inheriting its parent's working directory is redirected to its own.
  {
    const parent = makeAgent('session-parent')
    await announce(harness, parent)
    const parentDir = harness.directories.get('session-parent')
    const child = makeAgent('session-child')
    harness.directories.set('session-child', parentDir) // inherited projection from the fork prefix
    await announce(harness, child)
    const childDir = expectedDirectory('session-child')
    assert.notEqual(parentDir, childDir)
    assert.equal(harness.directories.get('session-child'), childDir)
    assert.equal(harness.directories.get('session-parent'), parentDir)
    assert.equal((await stat(childDir)).isDirectory(), true)
    assert.equal(child.session.header.cwd, root)

    const freshFork = makeAgent('session-fork-fresh')
    await announce(harness, freshFork)
    assert.equal(harness.directories.get('session-fork-fresh'), expectedDirectory('session-fork-fresh'))
  }

  // Side conversations are independent Sessions too.
  {
    await announce(harness, makeAgent('session-side', { origin: 'side' }))
    assert.equal(harness.directories.get('session-side'), expectedDirectory('session-side'))
  }

  // Subagents stay with their parent and never consume a per-session directory.
  {
    const before = harness.calls.set.length
    const parentDir = harness.directories.get('session-parent')
    await announce(harness, makeAgent('session-sub-root', { origin: 'subagent' }))
    await announce(harness, makeAgent('session-sub-child', { origin: 'subagent', cwd: parentDir }))
    assert.equal(harness.calls.set.length, before)
    assert.equal(existsSync(expectedDirectory('session-sub-root')), false)
    assert.equal(existsSync(expectedDirectory('session-sub-child')), false)
  }

  // Session ids are mapped to one safe path component inside the sessions parent.
  {
    assert.equal(sessionDirectoryName('session-123e4567-e89b-12d3-a456-426614174000'), 'session-123e4567-e89b-12d3-a456-426614174000')
    assert.equal(sessionDirectoryName('session-a_b-9'), 'session-a_b-9')
    for (const id of ['..', '.', '../escape', 'a/b', 'a\\b', 'CON', 'NUL', 'session-', 'session-..', 'session-中文']) {
      const directory = temporarySessionRoot(id)
      assert.equal(directory.startsWith(sessionsRoot() + sep), true)
      const inside = relative(sessionsRoot(), directory)
      assert.equal(inside.includes(sep), false, `${id} must map to a direct child`)
      assert.equal(inside.includes('/'), false, `${id} must not traverse directories`)
      assert.match(inside, /^session-[0-9a-f]{64}$/)
      assert.equal(directory, temporarySessionRoot(id))
    }
  }

  // Several Sessions announced concurrently each receive a distinct directory.
  {
    const before = harness.calls.set.length
    const ids = Array.from({ length: 8 }, (_, index) => `session-concurrent-${index}`)
    await Promise.all(ids.map((id) => announce(harness, makeAgent(id))))
    assert.equal(harness.calls.set.length, before + ids.length)
    const assigned = ids.map((id) => harness.directories.get(id))
    assert.equal(new Set(assigned.map((directory) => directory.toLowerCase())).size, ids.length)
    for (const id of ids) {
      assert.equal(harness.directories.get(id), expectedDirectory(id))
      assert.equal((await stat(expectedDirectory(id))).isDirectory(), true)
    }
  }

  // Per-session directory preparation failure rejects creation with context.
  {
    const blocked = join(sandbox, 'blocked-session-home')
    await mkdir(join(blocked, 'tmp', 'temporary-chat'), { recursive: true })
    await writeFile(join(blocked, 'tmp', SESSION_DIRECTORIES_NAME), 'occupied')
    process.env.DSH_HOME = blocked
    const blockedHarness = createHarness()
    await apply(blockedHarness.ctx)
    await assert.rejects(announce(blockedHarness, makeAgent('session-blocked')), /failed to prepare session directory/)
    assert.equal(blockedHarness.calls.set.length, 0)
    process.env.DSH_HOME = sandbox
  }

  // workingDirectory.set failures propagate unchanged; the directory was prepared.
  {
    const failure = new Error('working directory rejected')
    process.env.DSH_HOME = sandbox
    const failingHarness = createHarness({ setError: failure })
    await apply(failingHarness.ctx)
    await assert.rejects(announce(failingHarness, makeAgent('session-set-fails')), (error) => error === failure)
    assert.equal(failingHarness.calls.set.length, 1)
    assert.equal((await stat(expectedDirectory('session-set-fails'))).isDirectory(), true)
  }

  // The historic shared directory was never populated with per-session folders.
  assert.deepEqual(await readdir(root), [])

  // +---- Sticky-top Workspace ordering (0.4.0 behavior) ----

  // A newly created Workspace is prepended by DSH; the temporary Workspace
  // snaps back to the head while the newcomer keeps its place right below.
  {
    const sticky = createHarness({ workspaces: [virtualWorkspace('ws-temp', { path: root, title: WORKSPACE_TITLE }), virtualWorkspace('ws-alpha'), virtualWorkspace('ws-beta')] })
    await apply(sticky.ctx)
    assert.deepEqual(sticky.calls.insertBefore, [])
    sticky.prependWorkspace({ id: 'ws-denov8c' })
    assert.deepEqual(idsOf(sticky.state.workspaces), ['ws-denov8c', 'ws-temp', 'ws-alpha', 'ws-beta'])
    await waitFor(() => idsOf(sticky.state.workspaces)[0] === 'ws-temp', 'correction after a new Workspace arrived')
    await nextTurn()
    await nextTurn()
    assert.deepEqual(idsOf(sticky.state.workspaces), ['ws-temp', 'ws-denov8c', 'ws-alpha', 'ws-beta'])
    assert.deepEqual(sticky.calls.insertBefore, [{ id: 'ws-temp', beforeId: 'ws-denov8c' }])
    assert.equal(sticky.warnings.length, 0)
  }

  // Dragging「临时会话」down is a normal native write; it returns to the top and
  // every other Workspace keeps its relative order.
  {
    const sticky = createHarness({ workspaces: [virtualWorkspace('ws-temp', { path: root, title: WORKSPACE_TITLE }), virtualWorkspace('ws-alpha'), virtualWorkspace('ws-beta')] })
    await apply(sticky.ctx)
    const dragged = await sticky.registry.insertBefore('ws-temp', undefined)
    assert.deepEqual(dragged, ['ws-alpha', 'ws-beta', 'ws-temp'])
    await waitFor(() => idsOf(sticky.state.workspaces)[0] === 'ws-temp', 'correction after dragging down')
    await nextTurn()
    await nextTurn()
    assert.deepEqual(idsOf(sticky.state.workspaces), ['ws-temp', 'ws-alpha', 'ws-beta'])
    assert.deepEqual(sticky.calls.insertBefore.map((call) => call.beforeId), [undefined, 'ws-alpha'])
    assert.equal(sticky.warnings.length, 0)
  }

  // Several Workspace creations in one burst coalesce; the latest newcomer is
  // second and the temporary Workspace still ends up first.
  {
    const sticky = createHarness({ workspaces: [virtualWorkspace('ws-temp', { path: root, title: WORKSPACE_TITLE })] })
    await apply(sticky.ctx)
    sticky.prependWorkspace({ id: 'ws-burst-1' })
    sticky.prependWorkspace({ id: 'ws-burst-2' })
    sticky.prependWorkspace({ id: 'ws-burst-3' })
    assert.deepEqual(idsOf(sticky.state.workspaces), ['ws-burst-3', 'ws-burst-2', 'ws-burst-1', 'ws-temp'])
    await waitFor(() => idsOf(sticky.state.workspaces)[0] === 'ws-temp', 'correction after a burst of Workspace writes')
    await nextTurn()
    await nextTurn()
    assert.deepEqual(idsOf(sticky.state.workspaces), ['ws-temp', 'ws-burst-3', 'ws-burst-2', 'ws-burst-1'])
    assert.deepEqual(sticky.calls.insertBefore, [{ id: 'ws-temp', beforeId: 'ws-burst-3' }])
  }

  // Only global workspace writes can reorder; other domains, record updates,
  // and non-put operations are ignored without touching the registry.
  {
    const sticky = createHarness({ workspaces: [virtualWorkspace('ws-temp', { path: root, title: WORKSPACE_TITLE }), virtualWorkspace('ws-alpha')] })
    await apply(sticky.ctx)
    const listsBefore = sticky.calls.list
    sticky.emit('domain/changed', { domain: 'settings', table: '', key: '', operation: 'put', value: {} })
    sticky.emit('domain/changed', { domain: 'workspace', table: 'workspaces', key: 'ws-temp', operation: 'put', value: { title: '重命名' } })
    sticky.emit('domain/changed', { domain: 'workspace', table: '', key: '', operation: 'deleted' })
    await nextTurn()
    await nextTurn()
    assert.equal(sticky.calls.list, listsBefore)
    assert.deepEqual(sticky.calls.insertBefore, [])
    assert.equal(isWorkspaceOrderChange(null), false)
    assert.equal(isWorkspaceOrderChange({ domain: 'workspace', table: '', key: '', operation: 'put' }), true)
    assert.equal(isWorkspaceOrderChange({ domain: 'workspace', table: 'workspaces', key: 'x', operation: 'put' }), false)
  }

  // Deleting the temporary Workspace registration is respected: the active
  // plugin does not resurrect it; a later activation registers and pins it again.
  {
    const sticky = createHarness({ workspaces: [virtualWorkspace('ws-temp', { path: root, title: WORKSPACE_TITLE }), virtualWorkspace('ws-alpha'), virtualWorkspace('ws-beta')] })
    await apply(sticky.ctx)
    sticky.commitOrder(sticky.state.workspaces.filter((workspace) => workspace.id !== 'ws-temp'))
    await nextTurn()
    await nextTurn()
    await nextTurn()
    assert.deepEqual(idsOf(sticky.state.workspaces), ['ws-alpha', 'ws-beta'])
    assert.deepEqual(sticky.calls.insertBefore, [])
    assert.equal(sticky.warnings.length, 0)
    // Next activation: no registration exists for the scratch root, so the
    // plugin creates one (prepended) and keeps it first.
    await apply(sticky.ctx)
    assert.deepEqual(sticky.calls.create, [{ path: root, title: WORKSPACE_TITLE }])
    const recreated = sticky.state.workspaces[0]
    assert.equal(idsOf(sticky.state.workspaces)[0], recreated.id)
    assert.equal(recreated.path, root)
    assert.deepEqual(idsOf(sticky.state.workspaces), [recreated.id, 'ws-alpha', 'ws-beta'])
  }

  // A transient write failure is reported once without a hot retry loop; the
  // next registry change retries and succeeds.
  {
    const sticky = createHarness({ workspaces: [virtualWorkspace('ws-temp', { path: root, title: WORKSPACE_TITLE }), virtualWorkspace('ws-alpha')] })
    await apply(sticky.ctx)
    const failure = new Error('disk temporarily unavailable')
    sticky.state.failNextInsert = failure
    sticky.prependWorkspace({ id: 'ws-new' })
    await waitFor(() => sticky.warnings.length > 0, 'warning after failed order write')
    assert.match(sticky.warnings[0], /failed to keep the temporary Workspace at the top/)
    assert.match(sticky.warnings[0], /disk temporarily unavailable/)
    await nextTurn()
    await nextTurn()
    assert.deepEqual(idsOf(sticky.state.workspaces), ['ws-new', 'ws-temp', 'ws-alpha'])
    assert.equal(sticky.calls.insertBefore.length, 1)
    sticky.prependWorkspace({ id: 'ws-newer' })
    await waitFor(() => idsOf(sticky.state.workspaces)[0] === 'ws-temp', 'retry after a later Workspace write')
    await nextTurn()
    await nextTurn()
    assert.deepEqual(idsOf(sticky.state.workspaces), ['ws-temp', 'ws-newer', 'ws-new', 'ws-alpha'])
    assert.equal(sticky.warnings.length, 1)
  }

  // Once the plugin is disposed, its subscription and pending work stop;
  // later registry writes are no longer corrected.
  {
    const sticky = createHarness({ workspaces: [virtualWorkspace('ws-temp', { path: root, title: WORKSPACE_TITLE }), virtualWorkspace('ws-alpha')] })
    await apply(sticky.ctx)
    await sticky.dispose()
    sticky.prependWorkspace({ id: 'ws-after-dispose' })
    await nextTurn()
    await nextTurn()
    await nextTurn()
    assert.deepEqual(idsOf(sticky.state.workspaces), ['ws-after-dispose', 'ws-temp', 'ws-alpha'])
    assert.deepEqual(sticky.calls.insertBefore, [])
  }

  console.log('PASS host provisioning + pinned-top Workspace ordering + per-session directory isolation')
} finally {
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  await rm(sandbox, { recursive: true, force: true })
}
