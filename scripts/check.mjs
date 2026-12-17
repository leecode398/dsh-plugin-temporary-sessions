import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
const checks = []

function pass(message) {
  checks.push(message)
}

function check(condition, message) {
  if (!condition) failures.push(message)
}

function read(relative) {
  return readFileSync(join(root, relative), 'utf8')
}

function parseJson(relative) {
  try {
    return JSON.parse(read(relative))
  } catch (error) {
    failures.push(`${relative}: invalid JSON (${error.message})`)
    return null
  }
}

const pkg = parseJson('package.json')
if (pkg) {
  check(pkg.version === '0.4.0', 'package version must be 0.4.0')
  check(pkg.type === 'module', 'package.json must use ESM')
  check(pkg.dsh?.bundle?.patch === './cordis.patch.yml', 'package.json dsh.bundle.patch differs')
  check(pkg.dsh && !('client' in pkg.dsh), 'Host-only package must not declare dsh.client')
  check(!('peerDependencies' in pkg) && !('dependencies' in pkg), 'Host-only package must not add runtime dependencies')
  check(pkg.engines?.dsh === '^0.3.0-rc.3', 'package.json engines.dsh must match the running DSH version')
  const exports = Object.keys(pkg.exports ?? {}).sort()
  check(JSON.stringify(exports) === JSON.stringify(['.', './icon', './locale/*.json']), `unexpected package exports: ${exports.join(', ')}`)
  check(pkg.exports?.['.'] === './index.js' && pkg.exports?.['./icon'] === './icon.svg', 'package exports targets differ')
  check(!('client.js' in pkg.exports), 'client export must be removed')
  check(Array.isArray(pkg.files) && !pkg.files.includes('client.js'), 'files list must not contain client.js')
  for (const file of ['index.js', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg', 'scripts', 'test']) {
    check(pkg.files?.includes(file), `files list is missing ${file}`)
  }
  for (const target of ['./index.js', './icon.svg', './locale/zh.json', './locale/en.json']) {
    check(existsSync(join(root, target)), `package target is missing: ${target}`)
  }
  pass('Host-only manifest, exports, runtime range, and file declarations')
}

check(!existsSync(join(root, 'client.js')), 'obsolete client.js must be removed')
for (const file of ['index.js', 'scripts/check.mjs', 'test/host.test.mjs']) {
  const result = spawnSync(process.execPath, ['--check', join(root, file)], { encoding: 'utf8' })
  check(result.status === 0, `${file}: syntax check failed\n${result.stderr ?? ''}`)
}
pass('Host-only JavaScript syntax and removal of client.js')

const patch = read('cordis.patch.yml')
check(patch.includes('- insert:'), 'cordis.patch.yml must insert a row')
check(patch.includes('id: temporary-sessions'), 'cordis.patch.yml row id differs')
check(patch.includes("name: '@local/dsh-plugin-temporary-sessions'"), 'cordis.patch.yml package name differs')
pass('bundle patch row')

const host = read('index.js')
const hostImports = [...host.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].map((match) => match[1])
check(hostImports.every((specifier) => specifier.startsWith('node:')), `Host imports must be Node built-ins: ${hostImports.join(', ')}`)
check(host.includes("export const inject = ['workspaceRegistry', 'workingDirectory']"), 'Host must inject workspaceRegistry and workingDirectory')
check(host.includes("export const WORKSPACE_TITLE = '临时会话'"), 'Workspace title must be 临时会话')
check(host.includes("'tmp', 'temporary-chat'"), 'Workspace root must use tmp/temporary-chat')
check(host.includes("export const SESSION_DIRECTORIES_NAME = 'temporary-chat-sessions'"), 'per-session directories must live under the temporary-chat-sessions collection')
check(host.includes("createHash('sha256')"), 'unsafe Session ids must be hashed into a path-safe directory name')
check(host.includes('await mkdir(root, { recursive: true })'), 'Host must prepare the scratch Workspace directory recursively')
check(host.includes('await ctx.workspaceRegistry.resolveByPath(root)'), 'Host must resolve an existing Workspace before creating')
check(host.includes('existing ?? await ctx.workspaceRegistry.create(root, WORKSPACE_TITLE)'), 'Host must register the scratch Workspace with the managed title when absent')
check(host.includes("ctx.on('agent/created'"), 'Host must observe agent/created')
check(host.includes("if (source !== 'startup') return"), 'Host must allocate only for newly created Sessions')
check(host.includes('if (session.header.origin === \'subagent\') return'), 'Host must leave subagents with their parent directory')
check(host.includes('if (!samePath(session.header.cwd, workspaceRoot)) return'), 'Host must only act on Sessions whose header cwd is the temporary Workspace root')
check(host.includes('if (samePath(ctx.workingDirectory.get(session), target)) return'), 'Host must not reassign a Session already in its own directory')
check(host.includes('await mkdir(target, { recursive: true })'), 'Host must prepare each per-session directory')
check(host.includes('await ctx.workingDirectory.set(agent, target, signal)'), 'Host must move the Session through workingDirectory.set')
check(host.includes('export function isWorkspaceOrderChange(change)'), 'Host must recognize durable Workspace order changes')
check(host.includes('export async function pinTemporaryWorkspaceFirst(registry, workspaceId)'), 'Host must expose the idempotent pin-first operation')
check(host.includes('if (String(workspaces[0].id) === id) return false'), 'Pin-first must skip writing when already first')
check(host.includes('if (!workspaces.some((workspace) => String(workspace.id) === id)) return false'), 'Pin-first must not resurrect a deleted Workspace')
check(host.includes('await registry.insertBefore(workspaceId, workspaces[0].id)'), 'Pin-first must move the Workspace through workspaceRegistry.insertBefore')
check(host.includes("ctx.on('domain/changed'"), 'Host must observe durable domain changes for reordering')
check(host.includes('await waitOneTurn()'), 'Order drain must wait for the registry to publish its committed in-memory order')
check(host.includes('pendingOrderSignals += 1'), 'Order corrections must coalesce while a drain is pending')
check(host.includes('await pinTemporaryWorkspaceFirst(ctx.workspaceRegistry, workspace.id)'), 'Host must pin the Workspace on activation and on every order change')
check(host.includes("ctx.logger?.warn?.("), 'Order correction failures must be logged without an unhandled rejection')
check(!/header\.cwd\s*=/.test(host), 'Host must never overwrite the immutable Session header cwd')
for (const forbidden of ['webServer', 'connection.requestRejection', 'register(', 'createServer', '/api/temporary', 'client.js']) {
  check(!host.includes(forbidden), `Host contains removed runtime or route code: ${forbidden}`)
}
pass('native Workspace provisioning + pinned-top ordering + per-session directory allocation through public Host APIs')

const iconPath = join(root, 'icon.svg')
const icon = read('icon.svg')
check(statSync(iconPath).size <= 256 * 1024, 'icon.svg exceeds 256 KiB')
check(/^<svg\s[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(icon.trimStart()), 'icon.svg lacks an SVG namespace')
check(icon.includes('viewBox="0 0 36 36"'), 'icon.svg must use the 36px artwork viewBox')
for (const unsafe of ['<script', '<foreignObject', '<style', 'onload=', 'onclick=', '<image', 'href="http']) {
  check(!icon.toLowerCase().includes(unsafe.toLowerCase()), `icon.svg contains disallowed content: ${unsafe}`)
}
pass('original SVG icon asset constraints')

for (const locale of ['en', 'zh']) {
  const meta = parseJson(`locale/${locale}.json`)
  if (!meta) continue
  check(typeof meta.meta?.title === 'string' && meta.meta.title.trim() !== '', `locale/${locale}.json meta.title missing`)
  check(typeof meta.meta?.description === 'string' && meta.meta.description.trim() !== '', `locale/${locale}.json meta.description missing`)
  const expectedDetail = locale === 'en' ? 'docs/DETAIL.en.md' : 'docs/DETAIL.md'
  check(meta.meta?.detail === expectedDetail, `locale/${locale}.json meta.detail differs`)
  check(existsSync(join(root, expectedDetail)), `${expectedDetail} referenced by locale metadata is missing`)
  check(statSync(join(root, expectedDetail)).size <= 1024 * 1024, `${expectedDetail} exceeds the detail document limit`)
}
pass('en/zh display metadata and localized detail documents')

for (const file of [
  'index.js', 'cordis.patch.yml', 'icon.svg', 'README.md',
  'docs/DETAIL.md', 'docs/DETAIL.en.md', 'locale/en.json', 'locale/zh.json',
]) {
  check(existsSync(join(root, file)), `required Host-only bundle file is missing: ${file}`)
}
const zhDetail = read('docs/DETAIL.md')
const enDetail = read('docs/DETAIL.en.md')
for (const needle of ['0.3.0', '0.4.0', 'domain/changed', 'insertBefore', '始终', 'temporary-chat-sessions', 'workspace-root/change', '未分组', 'workspaceRegistry', '子代理']) {
  check(zhDetail.includes(needle), `docs/DETAIL.md is missing runtime topic: ${needle}`)
}
for (const needle of ['0.3.0', '0.4.0', 'domain/changed', 'insertBefore', 'always', 'temporary-chat-sessions', 'workspace-root/change', 'Ungrouped', 'workspaceRegistry', 'subagent']) {
  check(enDetail.toLowerCase().includes(needle.toLowerCase()), `docs/DETAIL.en.md is missing runtime topic: ${needle}`)
}
pass('bilingual documentation covers pinned-top ordering, isolation, and upgrade boundaries')

if (failures.length > 0) {
  console.error(`FAIL (${failures.length})`)
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}
console.log(`PASS (${checks.length} groups)`)
for (const message of checks) console.log(`- ${message}`)
