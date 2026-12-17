/**
 * Host half of the temporary-sessions bundle.
 *
 * Registers one dedicated scratch directory as a normal DSH Workspace. The
 * native Workspace browser then owns the group row, its "+" action, blank
 * reuse, sessions, pinning, archiving, and every other interaction.
 */
import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const name = 'temporary-sessions'
export const inject = ['workspaceRegistry']

export const WORKSPACE_TITLE = '临时会话'

/**
 * Dedicated directory shared by temporary sessions on this Host.
 * @returns {string} absolute scratch-workspace path.
 */
export function temporaryWorkspaceRoot() {
  const home = resolve(process.env.DSH_HOME || join(homedir(), '.dsh'))
  return join(home, 'tmp', 'temporary-chat')
}

/**
 * Ensure the scratch directory is registered as a Workspace. An existing
 * registration is reused exactly as-is, preserving its title and list order.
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
  if (existing === undefined) {
    await ctx.workspaceRegistry.create(root, WORKSPACE_TITLE)
  }
}
