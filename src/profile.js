import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CodedError, CODE } from './contracts.js'
import { patchPath } from './mcpRows.js'
import { packageOf, withTimeout } from './util.js'

const APPLY_TIMEOUT_MS = 30_000
/** 自身不参与代码击穿：正在执行重载的模块不能中途被换掉。 */
const SELF = 'dsh-livepatch'
const MAX_FILES = 20_000

/** 界面赖以生存的 loader entry：永远不允许重载/停用掉。 */
export const PROTECTED_IDS = new Set([
  'webserver', 'web', 'web-runtime', 'web-startup', 'modules', 'connection',
  'api-gateway', 'api-remotes', 'typert', 'typert-gateway', 'typert-loader',
  'client-runtime', 'client-hmr', 'hmr', 'cordis-client-runner',
])

/** 宿主 hmr 服务；缺方法一律 undefined，不抛。 */
export function getHmr(ctx) {
  try {
    const hmr = typeof ctx.get === 'function' ? ctx.get('hmr') : undefined
    if (!hmr) return undefined
    if (typeof hmr.runExclusive !== 'function') return undefined
    if (typeof hmr.reconcileProfile !== 'function') return undefined
    return hmr
  } catch {
    return undefined
  }
}

/** 宿主的三种返回形态，一个都不能翻译成“成功”。 */
export function classify(raw) {
  const value = raw ?? {}
  const pending = Array.isArray(value.pending) ? value.pending : []
  const warnings = Array.isArray(value.warnings) ? value.warnings : []
  const restartReason = typeof value.restartReason === 'string' ? value.restartReason : null
  const state = restartReason !== null || pending.length > 0 ? 'RestartRequired' : 'Committed'
  return { state, pending, restartReason, warnings }
}

/* ------------------------------------------------------------------ *
 * 代码击穿：Node 的 ESM loadCache 按 URL 记账，磁盘改了它照样命中旧模块，
 * 所以只 refresh 会「Committed 但仍是旧代码」。这里删掉该包所有文件的缓存项，
 * 下一次 import 才会真的读磁盘。
 * ------------------------------------------------------------------ */

/** profile 目录：与 ghost.js 同源（livepatch 自己的 junction）。 */
function profileDirOf() {
  try {
    return dirname(patchPath())
  } catch {
    return process.env.DSH_HOME || join(homedir(), '.dsh')
  }
}

/** 包目录：profile 的 node_modules 优先，其次 ~/.dsh/plugins。 */
export function packageDirOf(name) {
  if (typeof name !== 'string' || name === '') return null
  try {
    const req = createRequire(join(profileDirOf(), 'package.json'))
    return dirname(req.resolve(name + '/package.json'))
  } catch {
    /* 继续找本地插件目录 */
  }
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  const local = join(home, 'plugins', name)
  try {
    if (statSync(local).isDirectory()) return local
  } catch {
    /* 没有就是没有 */
  }
  return null
}

/** 包内全部文件的 file:// URL（跳过 node_modules/.git），给缓存逐出用。 */
export function packageFileUrls(dir) {
  const urls = []
  const seen = new Set()
  const walk = (current) => {
    if (urls.length >= MAX_FILES) return
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue
      const full = join(current, entry.name)
      if (seen.has(full)) continue
      seen.add(full)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      urls.push(pathToFileURL(full).href)
    }
  }
  walk(dir)
  return urls
}

/** 清掉一个包里所有模块的 ESM 缓存项；拿不到 loader.internal.loadCache 时返回 0。 */
export function evictPackageModules(ctx, name) {
  let loader
  try {
    loader = typeof ctx.get === 'function' ? ctx.get('loader') : undefined
  } catch {
    loader = undefined
  }
  const cache = loader && loader.internal ? loader.internal.loadCache : undefined
  if (!cache || typeof cache.delete !== 'function') return { evicted: 0, reason: 'no-loadCache' }
  const dir = packageDirOf(name)
  if (!dir) return { evicted: 0, reason: 'no-package-dir' }
  let evicted = 0
  for (const url of packageFileUrls(dir)) {
    try {
      cache.delete(url)
      evicted += 1
    } catch {
      /* 单条失败不影响其余 */
    }
  }
  return { evicted, reason: '' }
}

/** 包目录指纹：文件名 + 大小 + mtime，够判断磁盘是否被改过。 */
function fingerprintDir(dir) {
  const parts = []
  const walk = (current) => {
    if (parts.length >= MAX_FILES) return
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      try {
        const st = statSync(full)
        parts.push(entry.name + ':' + st.size + ':' + Math.trunc(st.mtimeMs))
      } catch {
        /* 读不到就跳过 */
      }
    }
  }
  walk(dir)
  parts.sort()
  return parts.join('|')
}

const FINGERPRINTS = new Map()
let fingerprintsSeeded = false

/** 对比上一次快照，返回磁盘有变化的 bundle 包名（首次调用只记录，不算变化）。 */
export function changedPackageNames() {
  let manifest
  try {
    manifest = JSON.parse(readFileSync(join(profileDirOf(), 'package.json'), 'utf8'))
  } catch {
    return []
  }
  const bundles = (manifest && manifest.dsh && manifest.dsh.profile && manifest.dsh.profile.bundles) || []
  const changed = []
  for (const name of bundles) {
    if (name === SELF) continue
    const dir = packageDirOf(name)
    if (!dir) continue
    const fp = fingerprintDir(dir)
    const previous = FINGERPRINTS.get(name)
    FINGERPRINTS.set(name, fp)
    if (fingerprintsSeeded && previous !== undefined && previous !== fp) changed.push(name)
  }
  fingerprintsSeeded = true
  return changed
}

/** 对磁盘有变化的包做缓存逐出（只动变化的，且不含自身）。 */
export function evictChangedPackages(ctx) {
  const changed = changedPackageNames()
  let evicted = 0
  for (const name of changed) {
    evicted += evictPackageModules(ctx, name).evicted
  }
  return { changed, evicted }
}

/** 对账一次：requiredIds 必须留空，否则宿主的 pending 会误判成失败。 */
export async function applyProfile(ctx) {
  const hmr = getHmr(ctx)