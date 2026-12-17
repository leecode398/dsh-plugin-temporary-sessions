/**
 * Host half of the temporary-sessions bundle.
 *
 * Registers one dedicated scratch directory as a normal DSH Workspace. The
 * native Workspace browser then owns the group row, its "+" action, blank
 * reuse, sessions, pinning, archiving, and every other interaction.
 *
 * Since 0.3.0, every newly created temporary Session also receives its own
 * working directory through `workingDirectory.set`. The immutable Session
 * header keeps the shared Workspace root, so the native grouping is unchanged
 * while tools, terminals, and file views follow the per-Session directory.
 *
 * Since 0.4.0, the temporary Workspace is also pinned to the head of the
 * durable Workspace order. Whenever the registry's order changes (a new
 * Workspace is created, the user drags rows, or another order write lands),
 * the plugin puts the managed Workspace back in front through the public
 * `workspaceRegistry.insertBefore` API.
 */
import { createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const name = 'temporary-sessions'
export const inject = ['workspaceRegistry', 'workingDirectory']

export const WORKSPACE_TITLE = '临时会话'

/** Collection that holds one scratch directory per new temporary Session. */
export const SESSION_DIRECTORIES_NAME = 'temporary-chat-sessions'

/** Storage-domain name whose global singleton holds the Workspace display order. */
const WORKSPACE_DOMAIN = 'workspace'

/** DSH data root, honouring an explicit DSH_HOME. */
function dshHome() {
  return resolve(process.env.DSH_HOME || join(homedir(), '.dsh'))
}

/**
 * Dedicated directory registered as the temporary Sessions Workspace.
 * Sessions keep this canonical directory in their immutable header.
 * @returns {string} absolute scratch-workspace path.
 */
export function temporaryWorkspaceRoot() {
  return join(dshHome(), 'tmp', 'temporary-chat')
}

/**
 * Parent directory of all per-Session scratch directories.
 * @returns {string} absolute path outside the shared Workspace root.
 */
export function temporarySessionsRoot() {
  return join(dshHome(), 'tmp', SESSION_DIRECTORIES_NAME)
}

/** DSH's generated identities stay readable; any other identity is hashed. */
const SAFE_DIRECTORY_NAME = /^session-[A-Za-z0-9_-]{1,128}$/

/**
 * Map a Session identity to exactly one safe path component. Ordinary
 * `session-<uuid>` identities are kept verbatim so the folder is easy to
 * recognise; unusual identities are replaced by a deterministic hash so they
 * can never escape the sessions directory.
 * @param {string} sessionId - Session identity.
 * @returns {string} safe single directory name.
 */
export function sessionDirectoryName(sessionId) {
  const id = String(sessionId)
  if (SAFE_DIRECTORY_NAME.test(id)) return id
  return `session-${createHash('sha256').update(id).digest('hex')}`
}

/**
 * Scratch directory owned by one Session.
 * @param {string} sessionId - Session identity.
 * @returns {string} absolute per-Session directory path.
 */
export function temporarySessionRoot(sessionId) {
  return join(temporarySessionsRoot(), sessionDirectoryName(sessionId))
}

/**
 * Whether a `domain/changed` notification may have rewritten the durable
 * Workspace display order. The workspace registry keeps that order in the
 * global singleton of its `workspace` domain; record writes never reorder.
 * @param {unknown} change - payload of a `domain/changed` event.
 * @returns {boolean} true for a committed global workspace write.
 */
export function isWorkspaceOrderChange(change) {
  return change !== null
    && typeof change === 'object'
    && change.domain === WORKSPACE_DOMAIN
    && change.table === ''
    && change.operation === 'put'
}

/**
 * Put the managed Workspace first when another Workspace currently precedes it.
 * A Workspace already first causes no write; a deleted Workspace is not
 * resurrected. Other Workspaces keep their relative order.
 * @param {{ list(): Array<{ id: string }>, insertBefore(id: string, beforeId?: string): Promise<readonly string[]> }} registry - DSH workspaceRegistry.
 * @param {string} workspaceId - id of the managed temporary Workspace.
 * @returns {Promise<boolean>} whether an order write was issued.
 */
export async function pinTemporaryWorkspaceFirst(registry, workspaceId) {
  const workspaces = registry.list()
  if (workspaces.length === 0) return false
  const id = String(workspaceId)
  if (String(workspaces[0].id) === id) return false
  if (!workspaces.some((workspace) => String(workspace.id) === id)) return false
  await registry.insertBefore(workspaceId, workspaces[0].id)
  return true
}

function samePath(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right
}

/**
 * Give a newly created temporary Session its own working directory.
 * Existing project Sessions, subagents, and resumed legacy Sessions stay put.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host context.
 * @param {{ id: string, session: any }} agent - announced Agent.
 * @param {string} workspaceRoot - canonical path of the temporary Workspace.
 * @param {AbortSignal | undefined} signal - creation cancellation.
 * @returns {Promise<void>}
 */
async function allocateTemporarySessionDirectory(ctx, agent, workspaceRoot, signal) {
  const session = agent.session
  // Subagents belong to their parent Session and must keep the parent's directory.
  if (session.header.origin === 'subagent') return
  // Only Sessions created in the temporary Workspace qualify; project Sessions are never touched.
  if (!samePath(session.header.cwd, workspaceRoot)) return
  const target = temporarySessionRoot(session.id)
  // Idempotence guard: a Session already working in its own directory is left alone.
  if (samePath(ctx.workingDirectory.get(session), target)) return
  try {
    await mkdir(target, { recursive: true })
  } catch (error) {
    throw new Error(`[temporary-sessions] failed to prepare session directory "${target}"`, { cause: error })
  }
  await ctx.workingDirectory.set(agent, target, signal)
}

/**
 * Ensure the scratch directory is registered as a Workspace and keep newly
 * created temporary Sessions in isolated working directories. An existing
 * Workspace registration is reused as-is, preserving its title. The managed
 * Workspace is kept at the top of the native Workspace list.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @returns {Promise<void>}
 */
export async function apply(ctx) {
  const root = temporaryWorkspaceRoot()
  try {
    await mkdir(root, { recursive: true })
  } catch (error) {
    throw new Error(`[temporary-sessions] failed to prepare scratch directory "${root}"`, { cause: error })
  }
  const existing = await ctx.workspaceRegistry.resolveByPath(root)
  const workspace = existing ?? await ctx.workspaceRegistry.create(root, WORKSPACE_TITLE)
  const workspaceRoot = workspace.path

  ctx.on('agent/created', async ({ agent, source, signal }) => {
    // 'startup' is a newly created Session (including forks). 'resume', 'clear',
    // and 'compact' reuse an existing Session, whose directory must not change.
    if (source !== 'startup') return
    await allocateTemporarySessionDirectory(ctx, agent, workspaceRoot, signal)
  })

  // Keep「临时会话」pinned to the head of the Workspace list. The order is
  // derived from the public registry projection, and every correction is a
  // normal durable insertBefore write, so the native UI stays in sync with no
  // private storage. A registry write emits domain/changed before its
  // in-memory order is published, so the drain waits one turn before reading
  // list(); notifications arriving while a correction is pending coalesce
  // into another pass of the same loop.
  let stopped = false
  let pendingOrderSignals = 0
  /** @type {Promise<void> | undefined} */
  let draining

  const waitOneTurn = () => new Promise((resolve) => setImmediate(resolve))

  const drainOrderCorrections = async () => {
    await waitOneTurn()
    while (!stopped && pendingOrderSignals > 0) {
      pendingOrderSignals = 0
      try {
        await pinTemporaryWorkspaceFirst(ctx.workspaceRegistry, workspace.id)
      } catch (error) {
        ctx.logger?.warn?.(`[temporary-sessions] failed to keep the temporary Workspace at the top: ${String(error)}`)
        return
      }
    }
  }

  const scheduleOrderCorrection = () => {
    if (stopped) return
    pendingOrderSignals += 1
    if (draining !== undefined) return
    draining = drainOrderCorrections().finally(() => { draining = undefined })
  }

  ctx.on('domain/changed', (change) => {
    if (!isWorkspaceOrderChange(change)) return
    scheduleOrderCorrection()
  })
  ctx.effect(() => async () => {
    stopped = true
    await draining
  })

  // Apply the policy immediately on activation/reload, then let any
  // correction queued by the resulting event (or a concurrent write) settle.
  await pinTemporaryWorkspaceFirst(ctx.workspaceRegistry, workspace.id)
  await draining
}
