import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { createRequire } from 'node:module'
import { patchPath } from './mcpRows.js'
import { packageOf } from './util.js'

/** 当前 profile 目录：靠 dsh-livepatch 自己的 junction 认出，和 patchPath 同源。 */
function profileDir() {
  return dirname(patchPath())
}

function homeRoot() {
  return process.env.DSH_HOME || join(homedir(), '.dsh')
}

/** profile 清单：dependencies 的键 + dsh.profile.bundles。读不到就抛，不猜。 */
function manifest() {
  const pkgPath = join(profileDir(), 'package.json')
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const deps = Object.keys((pkg && pkg.dependencies) || {})
  const bundles =
    pkg && pkg.dsh && pkg.dsh.profile && Array.isArray(pkg.dsh.profile.bundles)
      ? pkg.dsh.profile.bundles.filter((x) => typeof x === 'string')
      : []
  return { pkgPath, deps, bundles }
}

/** 进程里真正挂着的包，按包名归并（一个包可能被 include 出多条）。 */
function livePackages(ctx) {
  const loader = typeof ctx.get === 'function' ? ctx.get('loader') : undefined
  if (!loader || typeof loader.entries !== 'function') return undefined
  const byPkg = new Map()
  let raw = 0
  for (const entry of loader.entries()) {
    raw += 1
    const options = (entry && entry.options) || {}
    const pkg = packageOf(options.name)
    if (pkg === null) continue
    const prev = byPkg.get(pkg) || { package: pkg, entries: 0, active: 0 }
    prev.entries += 1
    const state = entry && entry.fiber && typeof entry.fiber.state === 'number' ? entry.fiber.state : null
    if (state === 2) prev.active += 1
    byPkg.set(pkg, prev)
  }
  return { rows: Array.from(byPkg.values()), rawEntries: raw }
}

function onDisk(name) {
  return (
    existsSync(join(profileDir(), 'node_modules', name)) ||
    existsSync(join(homeRoot(), 'plugins', name))
  )
}

/** 这个包现在还能不能从本进程解析到？内置包在 asar 里也能解析到，被删的包解析不到。 */
function resolvable(name) {
  let req
  try {
    req = createRequire(join(profileDir(), 'package.json'))
  } catch {
    return null
  }
  for (const spec of [name, name + '/package.json']) {
    try {
      req.resolve(spec)
      return true
    } catch {
      /* 试下一个写法 */
    }
  }
  return false
}

/**
 * 只读体检：把「进程里在跑」和「清单里还有」对一遍，按包名比对。
 * ghost = 清单无 + 磁盘无，却还活着；unlisted = 清单无但磁盘有；missing-files = 清单有但文件没了。
 * 只读：不写配置，不 dispose 任何东西。
 */
export function ghostReport(ctx) {
  let m
  try {
    m = manifest()
  } catch (error) {
    return { ok: false, code: 'no-manifest', message: '读不到 profile 清单: ' + String((error && error.message) || error) }
  }
  const live = livePackages(ctx)
  if (live === undefined) {
    return { ok: false, code: 'no-loader', message: '宿主未暴露 loader.entries()，无法判断进程内状态' }
  }
  const listed = new Set([...m.deps, ...m.bundles])
  const rows = live.rows.map((item) => {
    const inManifest = listed.has(item.package)
    const files = onDisk(item.package)
    const reachable = resolvable(item.package)
    const hostBuiltin = item.package.indexOf('@deepseek-ai/') === 0
    let verdict = 'ok'
    if (reachable === false) verdict = 'ghost'
    else if (reachable === true && !inManifest && hostBuiltin) verdict = 'host-builtin'
    else if (reachable === true && !inManifest) verdict = 'unlisted'
    return { ...item, inManifest, onDisk: files, resolvable: reachable, hostBuiltin, verdict }
  })
  const livePkgs = new Set(rows.map((r) => r.package))
  const notMounted = [...listed].filter((name) => !livePkgs.has(name))
  const ghosts = rows.filter((r) => r.verdict === 'ghost').sort((a, b) => b.entries - a.entries)
  const unlisted = rows.filter((r) => r.verdict === 'unlisted').sort((a, b) => b.entries - a.entries)
  const hostBuiltin = rows.filter((r) => r.verdict === 'host-builtin')
  const ok = rows.filter((r) => r.verdict === 'ok').sort((a, b) => a.package.localeCompare(b.package))
  return {
    ok: true,
    profile: profileDir(),
    counts: {
      packages: rows.length,
      rawEntries: live.rawEntries,
      listed: listed.size,
      ghost: ghosts.length,
      ok: ok.length,
      unlisted: unlisted.length,
      hostBuiltin: hostBuiltin.length,
      notMounted: notMounted.length,
    },
    ghosts,
    unlisted,
    hostBuiltin,
    ok,
    notMounted,
    advised:
      ghosts.length === 0 && unlisted.length === 0
        ? '没有幽灵：进程内挂载的包都在清单里。'
        : '幽灵 ' + ghosts.length + ' 个（文件已删仍在跑）、未登记 ' + unlisted.length + ' 个；只读体检不会动它们，重启 DSH 才清。'
  }
}
