import { randomUUID } from 'node:crypto'
import { CodedError, CODE, makeResult, stateForCode } from './contracts.js'
import { acquireLock, record, releaseLock, saveEvidence } from './evidence.js'
import { mcpEntries, toolNames } from './mcp.js'
import { removeServer, rowsByServer, saveServer, setEnabled } from './mcpRows.js'
import { applyProfile } from './profile.js'

const PHASE = { 0: 'pending', 1: 'loading', 2: 'active', 3: 'failed', 4: 'disposed', 5: 'unloading' }

/** 只读清单：补丁层的行 + 当前 live 条目，合并成一张表给 UI。 */
export function inventory(ctx) {
  let rows = new Map()
  try {
    rows = rowsByServer()
  } catch {
    rows = new Map()
  }
  const live = new Map()
  for (const entry of mcpEntries(ctx)) live.set(entry.options.config.serverName, entry)
  const names = new Set([...rows.keys(), ...live.keys()])
  const out = []
  for (const serverName of names) {
    const row = rows.get(serverName)
    const entry = live.get(serverName)
    const config = (row && row.config) || (entry && entry.options.config) || {}
    const state = entry && entry.fiber ? entry.fiber.state : undefined
    out.push({
      serverName,
      managed: row !== undefined,
      id: row ? row.id : null,
      transport: config.transport || (config.url ? 'http' : 'stdio'),
      command: config.command || null,
      url: config.url || null,
      mounted: entry !== undefined,
      phase: PHASE[state] || (entry ? 'unknown' : null),
      toolCount: toolNames(ctx, serverName).length,
    })
  }
  return out.sort((a, b) => a.serverName.localeCompare(b.serverName))
}

/** 一次管理操作：校验 → 取锁 → 写补丁层 → 立刻对账 → 落证据。 */
export async function runManage(ctx, req) {
  const opId = randomUUID()
  const t0 = Date.now()
  const op = req && req.op
  const kind = 'mcp.' + op
  let held = false
  try {
    if (!['enable', 'disable', 'save', 'delete'].includes(op)) {
      throw new CodedError(CODE.badParams, 'op 必须是 enable / disable / save / delete')
    }
    const serverName = op === 'save' ? (req.payload && req.payload.serverName) : req.serverName
    if (typeof serverName !== 'string' || serverName === '') {
      throw new CodedError(CODE.badParams, 'serverName 必填')
    }
    const lock = acquireLock(opId, kind)
    if (!lock.ok) throw new CodedError(CODE.busy, '已有操作在进行，请稍后重试')
    held = true
    let changed
    if (op === 'enable') changed = setEnabled(serverName, true)
    else if (op === 'disable') changed = setEnabled(serverName, false)
    else if (op === 'save') changed = saveServer(req.payload)
    else changed = removeServer(serverName)
    const applied = await applyProfile(ctx)
    const out = makeResult({
      opId, kind, state: applied.state, elapsedMs: Date.now() - t0,
      changed, pending: applied.pending, restartReason: applied.restartReason,
    })
    saveEvidence(opId, { at: new Date().toISOString(), pid: process.pid, request: { kind, serverName }, result: out })
    record('manage', { opId, kind, serverName, state: out.state })
    return out
  } catch (error) {
    const coded = error instanceof CodedError
    const code = coded ? error.code : null
    const out = makeResult({
      opId, kind, state: coded ? stateForCode(code) : 'Failed',
      elapsedMs: Date.now() - t0, code,
      message: String((error && error.message) || error),
    })
    saveEvidence(opId, { at: new Date().toISOString(), pid: process.pid, request: { kind }, result: out })
    record('refused', { opId, kind, state: out.state, code, message: out.message })
    return out
  } finally {
    if (held) releaseLock()
  }
}
