import { CodedError, CODE } from './contracts.js'
import { withTimeout } from './util.js'

/** 宿主 MCP 桥的包名：loader 条目按 options.name 认它。 */
const MCP_CLIENT_PACKAGE = '@deepseek-ai/dsh-mcp-client'
/** Cordis FiberState.DISPOSED：fiber 已销毁，不能再 restart。 */
const FIBER_DISPOSED = 4
const FIBER_PHASE = { 0: 'pending', 1: 'loading', 2: 'active', 3: 'failed', 4: 'disposed', 5: 'unloading' }
const RESTART_TIMEOUT_MS = 30_000

function getLoader(ctx) {
  try {
    return typeof ctx.get === 'function' ? ctx.get('loader') : undefined
  } catch {
    return undefined
  }
}

/** 所有已配置的 MCP 桥条目（按 config.serverName 去重前）。 */
export function mcpEntries(ctx) {
  const loader = getLoader(ctx)
  if (!loader || typeof loader.entries !== 'function') return []
  const rows = []
  for (const entry of loader.entries()) {
    const options = (entry && entry.options) || {}
    if (options.name !== MCP_CLIENT_PACKAGE) continue
    const config = options.config
    if (!config || typeof config !== 'object') continue
    if (typeof config.serverName !== 'string' || config.serverName === '') continue
    rows.push(entry)
  }
  return rows
}

/** 按 serverName 找 live 条目：不按条目 id 认，避免 include 子树的前缀问题。 */
export function findEntry(ctx, serverName) {
  return mcpEntries(ctx).find((entry) => entry.options.config.serverName === serverName)
}

/** 某服务器当前贡献的工具名（全名，mcp__<name>__ 前缀）。 */
export function toolNames(ctx, serverName) {
  let schemas = []
  try {
    const tools = typeof ctx.get === 'function' ? ctx.get('tools') : undefined
    if (tools && typeof tools.schemas === 'function') schemas = tools.schemas()
  } catch {
    schemas = []
  }
  const prefix = 'mcp__' + serverName + '__'
  const out = []
  for (const item of Array.isArray(schemas) ? schemas : []) {
    const name = item && item.name
    if (typeof name === 'string' && name.startsWith(prefix)) out.push(name)
  }
  return out
}

/** 只读清单：给 UI 和自检用。 */
export function listServers(ctx) {
  return mcpEntries(ctx).map((entry) => {
    const serverName = entry.options.config.serverName
    const fiber = entry.fiber
    const state = fiber && typeof fiber.state === 'number' ? fiber.state : undefined
    return {
      serverName,
      phase: FIBER_PHASE[state] || 'pending',
      toolCount: toolNames(ctx, serverName).length,
    }
  })
}

/** 两代 loader 的重挂：新版走 fiber.restart，旧版走 _dispose + init。 */
async function remount(entry, serverName) {
  if (typeof entry._dispose === 'function' && typeof entry.init === 'function') {
    await entry._dispose()
    await entry.init()
    return
  }
  const fiber = entry.fiber
  if (fiber === undefined || fiber.state === FIBER_DISPOSED) {
    throw new CodedError(CODE.notMounted, '服务器 ' + serverName + ' 的 fiber 已销毁，无法就地重连')
  }
  if (typeof fiber.restart !== 'function') {
    throw new CodedError(CODE.notMounted, '当前载入器不支持就地重连，请重启 dsh 进程')
  }
  await fiber.restart()
}

/** 就地重连一个 MCP 服务器，前后各拍一次工具快照。 */
export async function restartServer(ctx, serverName) {
  const entry = findEntry(ctx, serverName)
  if (entry === undefined) {
    throw new CodedError(CODE.notMounted, '未找到 MCP 服务器 ' + serverName + '（未配置或未挂载）')
  }
  const before = toolNames(ctx, serverName).length
  try {
    await withTimeout(remount(entry, serverName), RESTART_TIMEOUT_MS, CODE.restartTimeout, '重连超时 15s，子进程可能起不来')
  } catch (error) {
    if (error instanceof CodedError) throw error
    throw new CodedError(CODE.notMounted, String((error && error.message) || error))
  }
  const after = toolNames(ctx, serverName).length
  if (after === 0) {
    throw new CodedError(CODE.emptyAfter, '重连后 ' + serverName + ' 未贡献任何工具，可能半挂载')
  }
  return { before, after, toolDelta: after - before }
}
