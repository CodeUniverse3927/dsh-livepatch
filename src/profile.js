import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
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

/**
 * 逐出一个包里所有模块的 ESM 缓存项。
 * 关键：按缓存 key 反查（含真实路径与 node_modules/<name>/ 片段），而不是遍历文件系统拼 URL——
 * 拼接出来的 URL 与 loader 实际 import 的 URL 一旦不同，删 0 条却照样报「已清缓存」。
 */
export function evictPackageModules(ctx, name) {
  let loader
  try {
    loader = typeof ctx.get === 'function' ? ctx.get('loader') : undefined
  } catch {
    loader = undefined
  }
  const cache = loader && loader.internal ? loader.internal.loadCache : undefined
  if (!cache || typeof cache.delete !== 'function') return { evicted: 0, scanned: 0, reason: 'no-loadCache' }
  const dir = packageDirOf(name)
  if (!dir) return { evicted: 0, scanned: 0, reason: 'no-package-dir' }
  const dirs = new Set([dir])
  try {
    dirs.add(realpathSync(dir))
  } catch {
    /* 真实路径拿不到就只用原路径 */
  }
  const norm = (value) => String(value).replace(/\\/g, '/').toLowerCase()
  const prefixes = Array.from(dirs).map((value) => norm(value) + '/')
  const marker = 'node_modules/' + String(name).toLowerCase() + '/'
  let evicted = 0
  let scanned = 0
  for (const key of Array.from(cache.keys())) {
    scanned += 1
    const text = norm(safeDecode(key))
    if (!prefixes.some((prefix) => text.includes(prefix)) && !text.includes(marker)) continue
    try {
      cache.delete(key)
      evicted += 1
    } catch {
      /* 单条失败不影响其余 */
    }
  }
  return { evicted, scanned, reason: '' }
}

/** URL 里可能带百分号编码，解码失败就用原串。 */
function safeDecode(value) {
  const text = String(value)
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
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
  if (hmr === undefined) {
    throw new CodedError(CODE.noHmr, '宿主未暴露 hmr 服务（runExclusive / reconcileProfile 缺一）')
  }
  let bust = { changed: [], evicted: 0 }
  try {
    bust = evictChangedPackages(ctx)
  } catch {
    /* 击穿失败不阻断对账 */
  }
  let raw
  try {
    raw = await withTimeout(
      hmr.runExclusive(() => hmr.reconcileProfile()),
      APPLY_TIMEOUT_MS,
      CODE.timeout,
      '对账超时 30s，宿主未返回',
    )
  } catch (error) {
    if (error instanceof CodedError) throw error
    throw new CodedError(CODE.reconcileFailed, String((error && error.message) || error))
  }
  return { ...classify(raw), changed: { bustedPackages: bust.changed, evictedModules: bust.evicted } }
}

/**
 * 启停一个包：`entry.update({ disabled })` 是 cordis 真正的卸载/装载入口
 * （无参 update 会抛 "Cannot convert undefined or null to object"）。
 */
export async function setPackageEnabled(ctx, packageName, enabled) {
  const name = typeof packageName === 'string' ? packageName.trim() : ''
  if (name === '') throw new CodedError(CODE.badParams, '插件启停需要 package')
  let loader
  try {
    loader = typeof ctx.get === 'function' ? ctx.get('loader') : undefined
  } catch {
    loader = undefined
  }
  if (!loader || typeof loader.entries !== 'function') {
    throw new CodedError(CODE.noLoader, '宿主未暴露 loader.entries()，无法启停')
  }
  const targets = []
  const protectedHit = []
  for (const entry of loader.entries()) {
    const options = (entry && entry.options) || {}
    if (packageOf(options.name) !== name) continue
    if (PROTECTED_IDS.has(String((entry && entry.id) || ''))) {
      protectedHit.push(entry.id)
      continue
    }
    targets.push(entry)
  }
  if (targets.length === 0) {
    return {
      state: 'Refused',
      changed: { package: name, protected: protectedHit },
      pending: [],
      restartReason: null,
      message: protectedHit.length
        ? name + ' 含受保护条目（' + protectedHit.join('、') + '），不允许启停'
        : name + ' 当前未挂载，没有可启停的条目',
    }
  }
  let done = 0
  const errors = []
  for (const entry of targets) {
    if (typeof entry.update !== 'function') {
      errors.push(String((entry && entry.id) || '?') + ' 不支持 update()')
      continue
    }
    try {
      await withTimeout(
        Promise.resolve(entry.update({ disabled: !enabled })),
        APPLY_TIMEOUT_MS,
        CODE.timeout,
        (enabled ? '启用 ' : '停用 ') + name + ' 超时 30s',
      )
      done += 1
    } catch (error) {
      errors.push(String((error && error.message) || error))
    }
  }
  return {
    state: errors.length === 0 ? 'Committed' : 'Failed',
    changed: { package: name, enabled, updated: done, entries: targets.length },
    pending: [],
    restartReason: null,
    message: errors.length === 0
      ? name + (enabled ? ' 已启用 ' : ' 已停用 ') + done + ' 条'
      : '部分条目失败：' + errors.slice(0, 3).join('；'),
  }
}

/** 探测条目上可用的方法名，只为诊断「为什么没有 restart()」。 */
function methodsHint(entry) {
  try {
    const proto = entry ? Object.getPrototypeOf(entry) : null
    const names = proto ? Object.getOwnPropertyNames(proto) : []
    const own = entry ? Object.keys(entry) : []
    return '（原型：' + names.filter((n) => n !== 'constructor').join(',') + '；自身：' + own.join(',') + '）'
  } catch {
    return ''
  }
}

/**
 * 单包重载：先清掉该包的 ESM 缓存，再让 loader 重新导入这一个包。
 * 自身（dsh-livepatch）不做击穿——正在执行重载的模块不能中途被换掉。
 */
export async function reloadPackage(ctx, packageName) {
  const name = typeof packageName === 'string' ? packageName.trim() : ''
  if (name === '') throw new CodedError(CODE.badParams, 'profile.reload 需要 package')
  let loader
  try {
    loader = typeof ctx.get === 'function' ? ctx.get('loader') : undefined
  } catch {
    loader = undefined
  }
  if (!loader || typeof loader.entries !== 'function') {
    throw new CodedError(CODE.noLoader, '宿主未暴露 loader.entries()，无法按包重载')
  }
  const bust = name === SELF ? { evicted: 0, reason: 'self' } : evictPackageModules(ctx, name)
  const protectedHit = []
  const targets = []
  for (const entry of loader.entries()) {
    const options = (entry && entry.options) || {}
    if (packageOf(options.name) !== name) continue
    if (PROTECTED_IDS.has(String((entry && entry.id) || ''))) {
      protectedHit.push(entry.id)
      continue
    }
    targets.push(entry)
  }
  if (targets.length === 0 && protectedHit.length > 0) {
    return {
      state: 'Refused',
      changed: { package: name, protected: protectedHit },
      pending: [],
      restartReason: null,
      message: name + ' 含受保护条目（' + protectedHit.join('、') + '），不允许重载',
    }
  }
  if (targets.length === 0) {
    const applied = await applyProfile(ctx)
    return {
      state: applied.state,
      changed: { package: name, mounted: false, mode: 'reconcile', evictedModules: bust.evicted },
      pending: applied.pending,
      restartReason: applied.restartReason,
      message: name + ' 当前未挂载，已走一次全量对账',
    }
  }
  const method = typeof targets[0].refresh === 'function'
    ? 'refresh'
    : typeof targets[0].update === 'function'
      ? 'update'
      : typeof targets[0].restart === 'function'
        ? 'restart'
        : null
  if (method === null) {
    const applied = await applyProfile(ctx)
    return {
      state: applied.state,
      changed: { package: name, entries: targets.length, mode: 'reconcile', evictedModules: bust.evicted },
      pending: applied.pending,
      restartReason: applied.restartReason,
      message: '宿主 loader 条目没有 refresh/update/restart' + methodsHint(targets[0]) + '，已走一次全量对账',
    }
  }
  let done = 0
  const errors = []
  for (const entry of targets) {
    try {
      await withTimeout(Promise.resolve(entry[method]()), APPLY_TIMEOUT_MS, CODE.timeout, '重载 ' + name + ' 超时 30s')
      done += 1
    } catch (error) {
      errors.push(String((error && error.message) || error))
    }
  }
  return {
    state: errors.length === 0 ? 'Committed' : 'Failed',
    changed: { package: name, restarted: done, entries: targets.length, method, evictedModules: bust.evicted },
    pending: [],
    restartReason: null,
    message: errors.length === 0
      ? name + ' 已重载 ' + done + ' 条（' + method + '，清缓存 ' + bust.evicted + ' 项）'
      : '部分条目重启失败：' + errors.slice(0, 3).join('；'),
  }
}

/* ------------------------------------------------------------------ *
 * 只读诊断：把宿主动态结构摊开，用来回答「热重载为什么没换代码」。
 * 只看不写，拿不到的一律 null，不抛。
 * ------------------------------------------------------------------ */
export function diagnose(ctx, packageName) {
  const out = { node: process.version, platform: process.platform }
  try {
    const hmr = typeof ctx.get === 'function' ? ctx.get('hmr') : undefined
    out.hmr = hmr
      ? {
        proto: Object.getOwnPropertyNames(Object.getPrototypeOf(hmr) || {}).filter((n) => n !== 'constructor').sort(),
        own: Object.keys(hmr).slice(0, 40).sort(),
        runExclusive: typeof hmr.runExclusive,
        reconcileProfile: typeof hmr.reconcileProfile,
      }
      : null
  } catch (error) {
    out.hmr = { error: String((error && error.message) || error) }
  }
  let loader
  try {
    loader = typeof ctx.get === 'function' ? ctx.get('loader') : undefined
  } catch {
    loader = undefined
  }
  const internal = loader && loader.internal
  out.loaderInternal = internal ? Object.keys(internal).sort() : null
  const cache = internal && internal.loadCache
  if (cache && typeof cache.keys === 'function') {
    const keys = Array.from(cache.keys())
    out.loadCache = { size: keys.length, sample: keys.slice(0, 5).map((k) => String(k).slice(-90)) }
    const first = keys.length ? cache.get(keys[0]) : undefined
    if (first && typeof first === 'object') {
      out.moduleJob = {
        keys: Object.keys(first).slice(0, 20).sort(),
        hasModule: Boolean(first.module),
        url: String(first.url || '').slice(-90),
      }
    }
  } else {
    out.loadCache = { size: null, reason: 'no-loadCache' }
  }
  if (typeof packageName === 'string' && packageName !== '') {
    const dir = packageDirOf(packageName)
    out.packageDir = dir
    if (cache && typeof cache.keys === 'function' && dir) {
      const needle = dir.replace(/\\/g, '/').toLowerCase()
      const hit = Array.from(cache.keys()).filter((k) => String(k).replace(/\\/g, '/').toLowerCase().includes(needle))
      out.packageCacheKeys = { count: hit.length, sample: hit.slice(0, 4).map((k) => String(k).slice(-90)) }
    }
    const rows = []
    if (loader && typeof loader.entries === 'function') {
      for (const entry of loader.entries()) {
        const options = (entry && entry.options) || {}
        if (packageOf(options.name) !== packageName) continue
        rows.push({
          id: String((entry && entry.id) || ''),
          name: String(options.name || ''),
          proto: Object.getOwnPropertyNames(Object.getPrototypeOf(entry) || {}).filter((n) => n !== 'constructor').sort(),
          disabled: Boolean(entry && entry.disabled),
        })
      }
    }
    out.entries = rows
  }
  return out
}

/* ------------------------------------------------------------------ *
 * 硬重载：refresh 只重建 fiber，不重读磁盘（这正是「改 lib 模块不生效」的根因）。
 * 真正让模块重新 import 的入口是 entry.update({ disabled })——卸载再装载。
 * ------------------------------------------------------------------ */
export async function hardReloadPackage(ctx, packageName) {
  const name = typeof packageName === 'string' ? packageName.trim() : ''
  if (name === '') throw new CodedError(CODE.badParams, 'hard reload 需要 package')
  let loader
  try {
    loader = typeof ctx.get === 'function' ? ctx.get('loader') : undefined
  } catch {
    loader = undefined
  }
  if (!loader || typeof loader.entries !== 'function') {
    throw new CodedError(CODE.noLoader, '宿主未暴露 loader.entries()，无法硬重载')
  }
  const bust = evictPackageModules(ctx, name)
  const protectedHit = []
  const targets = []
  for (const entry of loader.entries()) {
    const options = (entry && entry.options) || {}
    if (packageOf(options.name) !== name) continue
    if (PROTECTED_IDS.has(String((entry && entry.id) || ''))) {
      protectedHit.push(entry.id)
      continue
    }
    targets.push(entry)
  }
  if (targets.length === 0 && protectedHit.length > 0) {
    return {
      state: 'Refused',
      changed: { package: name, protected: protectedHit },
      pending: [],
      restartReason: null,
      message: name + ' 含受保护条目（' + protectedHit.join('、') + '），不允许重载',
    }
  }
  if (targets.length === 0) {
    const applied = await applyProfile(ctx)
    return {
      state: applied.state,
      changed: { package: name, mounted: false, mode: 'reconcile', evictedModules: bust.evicted, scannedModules: bust.scanned },
      pending: applied.pending,
      restartReason: applied.restartReason,
      message: name + ' 当前未挂载，已走一次全量对账',
    }
  }
  const usable = targets.filter((entry) => typeof entry.update === 'function')
  if (usable.length === 0) {
    const applied = await applyProfile(ctx)
    return {
      state: applied.state,
      changed: { package: name, entries: targets.length, mode: 'reconcile', evictedModules: bust.evicted, scannedModules: bust.scanned },
      pending: applied.pending,
      restartReason: applied.restartReason,
      message: '条目没有 update()' + methodsHint(targets[0]) + '，已走一次全量对账',
    }
  }
  // 自身不能在自己的调用栈里被卸载：先排定自动装载，再立刻卸载。
  if (name === SELF) {
    const timer = setTimeout(() => {
      for (const entry of usable) {
        Promise.resolve(entry.update({ disabled: false })).catch(() => {})
      }
    }, 500)
    if (typeof timer.unref === 'function') timer.unref()
    for (const entry of usable) {
      try {
        await Promise.resolve(entry.update({ disabled: true }))
      } catch {
        /* 卸载自身的异常不必上报 */
      }
    }
    return {
      state: 'Committed',
      changed: { package: name, entries: usable.length, method: 'self-disable+auto-enable', evictedModules: bust.evicted, scannedModules: bust.scanned },
      pending: [],
      restartReason: null,
      message: name + ' 已卸载自身，500ms 后自动重新装载（新代码生效后看 /status 版本）',
    }
  }
  let done = 0
  const errors = []
  for (const entry of usable) {
    try {
      await withTimeout(
        Promise.resolve(entry.update({ disabled: true })),
        APPLY_TIMEOUT_MS,
        CODE.timeout,
        '停用 ' + name + ' 超时 30s',
      )
      await withTimeout(
        Promise.resolve(entry.update({ disabled: false })),
        APPLY_TIMEOUT_MS,
        CODE.timeout,
        '启用 ' + name + ' 超时 30s',
      )
      done += 1
    } catch (error) {
      errors.push(String((error && error.message) || error))
    }
  }
  return {
    state: errors.length === 0 ? 'Committed' : 'Failed',
    changed: { package: name, reloaded: done, entries: usable.length, method: 'disable+enable', evictedModules: bust.evicted, scannedModules: bust.scanned },
    pending: [],
    restartReason: null,
    message: errors.length === 0
      ? name + ' 已硬重载 ' + done + ' 条（disable→enable，命中缓存 ' + bust.evicted + '/' + bust.scanned + ' 项）'
      : '硬重载失败：' + errors.slice(0, 3).join('；'),
  }
}

