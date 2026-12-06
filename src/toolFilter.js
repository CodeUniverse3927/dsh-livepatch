import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dataRoot } from './evidence.js'

/**
 * 逐工具禁用：宿主内置的 mcp-client 没有 disabledTools 这类字段，
 * 所以不改配置，而是在工具层用 ctx.tools.guard 拦下被禁用的 mcp__<server>__<tool>。
 * 名单落盘到 ~/.dsh/livepatch/disabled-tools.json，重启后依然生效。
 */
let store = null

function filePath() {
  return join(dataRoot(), 'disabled-tools.json')
}

function load() {
  if (store) return store
  store = new Map()
  try {
    const raw = JSON.parse(readFileSync(filePath(), 'utf8'))
    for (const [server, list] of Object.entries(raw || {})) {
      if (Array.isArray(list)) store.set(server, new Set(list.filter((item) => typeof item === 'string')))
    }
  } catch {
    /* 没有名单就是空 */
  }
  return store
}

function save() {
  try {
    mkdirSync(dataRoot(), { recursive: true })
    const plain = {}
    for (const [server, set] of load()) plain[server] = [...set].sort()
    writeFileSync(filePath(), JSON.stringify(plain, null, 2), 'utf8')
  } catch {
    /* 落盘失败不影响本轮拦截 */
  }
}

export function disabledToolsOf(server) {
  const set = load().get(server)
  return set ? [...set] : []
}

export function isToolDisabled(server, tool) {
  const set = load().get(server)
  return Boolean(set && set.has(tool))
}

export function setToolDisabled(server, tool, disabled) {
  const map = load()
  let set = map.get(server)
  if (!set) {
    if (!disabled) return false
    set = new Set()
    map.set(server, set)
  }
  if (disabled) set.add(tool)
  else set.delete(tool)
  if (set.size === 0) map.delete(server)
  save()
  return true
}

/** tools.guard 回调：返回原因即拒绝，undefined 放行。 */
export function toolGuardRefusal(exec) {
  const name = String((exec && exec.name) || '')
  if (!name.startsWith('mcp__')) return undefined
  const rest = name.slice('mcp__'.length)
  const index = rest.indexOf('__')
  if (index <= 0) return undefined
  const server = rest.slice(0, index)
  const tool = rest.slice(index + 2)
  if (!isToolDisabled(server, tool)) return undefined
  return 'MCP 工具 ' + server + '.' + tool + ' 已被 dsh-livepatch 停用；需要时先启用它'
}
