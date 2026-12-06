import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// 把数据目录隔离到临时目录，测试不碰真实 ~/.dsh/hotswap
process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'livepatch-test-'))

const { CODE, makeResult, stateForCode } = await import('../src/contracts.js')
const { withTimeout } = await import('../src/util.js')
const { classify, applyProfile } = await import('../src/profile.js')
const { findEntry, listServers, restartServer, toolNames } = await import('../src/mcp.js')
const { run } = await import('../src/orchestrator.js')

const PKG = '@deepseek-ai/dsh-mcp-client'

function fakeCtx(overrides = {}) {
  const services = {
    hmr: { runExclusive: (fn) => fn(), reconcileProfile: () => ({ pending: [], warnings: [] }) },
    loader: { entries: () => [] },
    tools: { schemas: () => [] },
    ...overrides,
  }
  return { get: (key) => services[key] }
}

function mcpEntry(serverName, state = 2, restart = async () => {}) {
  return { options: { name: PKG, config: { serverName } }, fiber: { state, restart } }
}

test('classify: 空 pending 就是 Committed', () => {
  assert.equal(classify({ pending: [], warnings: [] }).state, 'Committed')
})

test('classify: pending 或 restartReason 一律 RestartRequired', () => {
  assert.equal(classify({ pending: ['x'] }).state, 'RestartRequired')
  assert.equal(classify({ restartReason: 'native dep' }).state, 'RestartRequired')
})

test('withTimeout: 超时抛 E104', async () => {
  await assert.rejects(
    () => withTimeout(new Promise(() => {}), 20, CODE.timeout, 'timeout'),
    (error) => error.code === CODE.timeout,
  )
})

test('applyProfile: 没 hmr 抛 E101', async () => {
  await assert.rejects(() => applyProfile(fakeCtx({ hmr: undefined })), (e) => e.code === CODE.noHmr)
})

test('applyProfile: 宿主抛异常包成 E102', async () => {
  const ctx = fakeCtx({ hmr: { runExclusive: () => { throw new Error('boom') }, reconcileProfile: () => ({}) } })
  await assert.rejects(() => applyProfile(ctx), (e) => e.code === CODE.reconcileFailed)
})

test('applyProfile: 正常提交', async () => {
  const out = await applyProfile(fakeCtx())
  assert.equal(out.state, 'Committed')
})

test('mcp: 按 serverName 找条目、列清单、算工具前缀', () => {
  const ctx = fakeCtx({
    loader: { entries: () => [mcpEntry('mcp-solidworks')] },
    tools: { schemas: () => [{ name: 'mcp__mcp-solidworks__get_status' }, { name: 'other' }] },
  })
  assert.ok(findEntry(ctx, 'mcp-solidworks'))
  assert.equal(toolNames(ctx, 'mcp-solidworks').length, 1)
  assert.deepEqual(listServers(ctx)[0], { serverName: 'mcp-solidworks', phase: 'active', toolCount: 1 })
})

test('restartServer: 调一次 fiber.restart 并给出工具差', async () => {
  let calls = 0
  const entry = mcpEntry('mcp-solidworks', 2, async () => { calls += 1 })
  const ctx = fakeCtx({
    loader: { entries: () => [entry] },
    tools: { schemas: () => [{ name: 'mcp__mcp-solidworks__a' }] },
  })
  const out = await restartServer(ctx, 'mcp-solidworks')
  assert.equal(calls, 1)
  assert.deepEqual(out, { before: 1, after: 1, toolDelta: 0 })
})

test('restartServer: 找不到条目抛 E202', async () => {
  await assert.rejects(() => restartServer(fakeCtx(), 'nope'), (e) => e.code === CODE.notMounted)
})

test('restartServer: 重连后零工具抛 E203', async () => {
  const ctx = fakeCtx({ loader: { entries: () => [mcpEntry('mcp-x')] } })
  await assert.rejects(() => restartServer(ctx, 'mcp-x'), (e) => e.code === CODE.emptyAfter)
})

test('run: 非法 kind 走 Refused + E301 并落证据', async () => {
  const out = await run(fakeCtx(), { kind: 'nope' })
  assert.equal(out.state, 'Refused')
  assert.equal(out.code, CODE.badParams)
  assert.equal(stateForCode(CODE.badParams), 'Refused')
  assert.equal(makeResult({ state: 'Committed' }).ok, true)
})

test('run: 有锁在跑时 E103 且不重复执行', async () => {
  writeFileSync(join(process.env.DSH_HOME, 'livepatch', '.lock'), JSON.stringify({ opId: 'other', at: Date.now() }))
  const out = await run(fakeCtx(), { kind: 'profile.apply' })
  assert.equal(out.state, 'Refused')
  assert.equal(out.code, CODE.busy)
})
