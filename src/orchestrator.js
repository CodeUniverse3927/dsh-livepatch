import { randomUUID } from 'node:crypto'
import { CodedError, CODE, makeResult, stateForCode } from './contracts.js'
import { acquireLock, record, releaseLock, saveEvidence } from './evidence.js'
import { applyProfile, hardReloadPackage, reloadPackage } from './profile.js'
import { restartServer } from './mcp.js'

const KINDS = new Set(['profile.apply', 'profile.reload', 'mcp.restart'])

function validate(request) {
  const kind = request && request.kind
  if (typeof kind !== 'string' || !KINDS.has(kind)) {
    throw new CodedError(CODE.badParams, 'kind 必须是 profile.apply / profile.reload / mcp.restart')
  }
  if (kind === 'profile.reload') {
    const pkg = request.package
    if (typeof pkg !== 'string' || pkg === '') {
      throw new CodedError(CODE.badParams, 'profile.reload 需要 package')
    }
  }
  if (kind === 'mcp.restart') {
    const name = request.serverName
    if (typeof name !== 'string' || name === '') {
      throw new CodedError(CODE.badParams, 'mcp.restart 需要 serverName')
    }
  }
}

/** 一次操作：校验 → 取锁 → 分发 → 落证据 → 释放锁。绝不排队。 */
export async function run(ctx, request) {
  const opId = randomUUID()
  const t0 = Date.now()
  const kind = request && typeof request.kind === 'string' ? request.kind : null
  let held = false
  try {
    validate(request)
    const lock = acquireLock(opId, request.kind)
    if (!lock.ok) {
      const who = lock.holder && lock.holder.opId ? lock.holder.opId : '未知'
      throw new CodedError(CODE.busy, '已有操作在进行（' + who + '），请稍后重试')
    }
    held = true
    let engine
    if (request.kind === 'profile.apply') engine = await applyProfile(ctx)
    else if (request.kind === 'profile.reload') {
      engine = request.mode === 'soft'
        ? await reloadPackage(ctx, request.package)
        : await hardReloadPackage(ctx, request.package)
    }
    else engine = { state: 'Committed', changed: await restartServer(ctx, request.serverName) }
    const out = makeResult({
      opId, kind, state: engine.state, elapsedMs: Date.now() - t0,
      changed: engine.changed || {}, pending: engine.pending || [],
      restartReason: engine.restartReason || null,
      message: engine.message || null,
    })
    saveEvidence(opId, { at: new Date().toISOString(), pid: process.pid, request, result: out })
    record('apply', { opId, kind, state: out.state, elapsedMs: out.elapsedMs })
    return out
  } catch (error) {
    const coded = error instanceof CodedError
    const code = coded ? error.code : null
    const out = makeResult({
      opId, kind,
      state: coded ? stateForCode(code) : 'Failed',
      elapsedMs: Date.now() - t0,
      code,
      message: String((error && error.message) || error),
    })
    saveEvidence(opId, { at: new Date().toISOString(), pid: process.pid, request, result: out })
    record('refused', { opId, kind, state: out.state, code, message: out.message })
    return out
  } finally {
    if (held) releaseLock()
  }
}
