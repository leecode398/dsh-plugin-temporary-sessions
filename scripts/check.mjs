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
  check(pkg.version === '0.2.0', 'package version must be 0.2.0')
  check(pkg.type === 'module', 'package.json must use ESM')
  check(pkg.dsh?.bundle?.patch === './cordis.patch.yml', 'package.json dsh.bundle.patch differs')
  check(pkg.dsh && !('client' in pkg.dsh), 'Host-only package must not declare dsh.client')
  check(!('peerDependencies' in pkg) && !('dependencies' in pkg), 'Host-only package must not add runtime dependencies')
  check(pkg.engines?.dsh === '^0.3.0-rc.2', 'package.json engines.dsh differs from the running-version range')
  const exports = Object.keys(pkg.exports ?? {}).sort()
  check(JSON.stringify(exports) === JSON.stringify(['.', './icon', './locale/*.json']), `unexpected package exports: ${exports.join(', ')}`)
  check(pkg.exports?.['.'] === './index.js' && pkg.exports?.['./icon'] === './icon.svg', 'package exports targets differ')
  check(!('client.js' in pkg.exports), 'client export must be removed')
  check(Array.isArray(pkg.files) && !pkg.files.includes('client.js'), 'files list must not contain client.js')
  for (const file of ['index.js', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg']) {
    check(pkg.files?.includes(file), `files list is missing ${file}`)
  }
  for (const target of ['./index.js', './icon.svg', './locale/zh.json', './locale/en.json']) {
    check(existsSync(join(root, target)), `package target is missing: ${target}`)
  }
  pass('Host-only manifest, exports, and file declarations')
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
check(host.includes("export const inject = ['workspaceRegistry']"), 'Host must inject only workspaceRegistry')
check(host.includes('export const WORKSPACE_TITLE = \'临时会话\''), 'Workspace title must be 临时会话')
check(host.includes("'tmp', 'temporary-chat'"), 'scratch Workspace path must use tmp/temporary-chat')
check(host.includes('await mkdir(root, { recursive: true })'), 'Host must prepare the scratch directory recursively')
check(host.includes('await ctx.workspaceRegistry.resolveByPath(root)'), 'Host must resolve an existing Workspace before creating')
check(host.includes('await ctx.workspaceRegistry.create(root, WORKSPACE_TITLE)'), 'Host must register the scratch Workspace with the managed title')
for (const forbidden of ['webServer', 'connection.requestRejection', 'register(', 'createServer', '/api/temporary', 'client.js']) {
  check(!host.includes(forbidden), `Host contains removed runtime or route code: ${forbidden}`)
}
check(!host.includes('temporary-sessions/<sessionId>'), 'Host must not allocate per-session directories')
pass('Host-only provisioning logic and absence of custom routes')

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
for (const needle of ['temporary-chat', '未分组', '共享草稿目录', 'workspaceRegistry']) {
  check(zhDetail.includes(needle), `docs/DETAIL.md is missing upgrade/runtime topic: ${needle}`)
}
for (const needle of ['temporary-chat', 'Ungrouped', 'shared scratch directory', 'workspaceRegistry']) {
  check(enDetail.toLowerCase().includes(needle.toLowerCase()), `docs/DETAIL.en.md is missing upgrade/runtime topic: ${needle}`)
}
pass('Host-only documentation and upgrade boundaries')

if (failures.length > 0) {
  console.error(`FAIL (${failures.length})`)
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}
console.log(`PASS (${checks.length} groups)`)
for (const message of checks) console.log(`- ${message}`)
