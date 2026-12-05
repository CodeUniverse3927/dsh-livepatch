import { inventory, runManage } from './mcpManage.js'
import { run } from './orchestrator.js'
import { ghostReport } from './ghost.js'
import { markUiReload, noteActivity } from './activity.js'
import { setPackageEnabled } from './profile.js'
import { disabledToolsOf, setToolDisabled, toolGuardRefusal } from './toolFilter.js'
import { toolNames } from './mcp.js'

/**
 * 模型可直接调用的热加载工具。改完插件源码 / client.js / MCP 配置后，
 * 由模型自己调用这里完成生效，不再回落到「让用户在面板里点按钮」的老路径。
 */
const HINT = '这是 DSH 热加载的唯一入口：改完插件源码、client.js、MCP 配置或插件清单后直接调用本工具完成生效，'
  + '不要在回复里要求用户打开面板点按钮、也不要让用户手动刷新页面；生效结果看本工具的返回文本。'

const TEXT_OUTPUT = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: String(value) }],
}

function sessionOf(exec) {
  try {
    const session = exec && exec.agent && exec.agent.session
    return session && session.id ? String(session.id) : ''
  } catch {
    return ''
  }
}

function describeResult(result) {
  const value = result && typeof result === 'object' ? result : {}
  const bits = [value.state || (value.ok ? 'Committed' : 'Failed')]
  if (value.code) bits.push(value.code)
  if (value.elapsedMs != null) bits.push(value.elapsedMs + ' ms')
  if (value.message) bits.push(value.message)
  const changed = value.changed && typeof value.changed === 'object' ? value.changed : null
  if (changed) {
    const keys = Object.keys(changed)
    if (keys.length) bits.push('变更：' + keys.map((key) => key + '=' + JSON.stringify(changed[key])).join('、'))
  }
  return bits.join(' · ')
}

function record(sessionId, tool, action, summary, result) {
  const ok = Boolean(result && (result.state === 'Committed' || result.state === 'RestartRequired' || result.ok === true))
  noteActivity({
    sessionId, tool, action, summary, ok,
    state: (result && result.state) || (ok ? 'Committed' : 'Failed'),
    message: (result && result.message) || '',
  })
  return ok
}

function pluginsTool(ctx) {
  return {
    name: 'lp_plugins',
    description: '查看与热加载 DSH 插件（dsh-livepatch）。' + HINT
      + ' 优先级：能定位到具体包时一律用 reload_one 只重载那一个；'
      + '只有无法确定是哪个包、或用户明确要求全部对账时才用 reload；'
      + 'reload_everything（插件 + 全部 MCP）是最后手段，仅当用户明确要求全部重载时使用。'
      + ' action=list 列出每个插件的状态与条目数；reload_one 只重载 package 指定的那个包；'
      + 'enable / disable 启停一个包（需 package）；webserver、connection、hmr 等界面关键条目受保护，不允许重载或启停。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'reload_one', 'reload', 'enable', 'disable', 'reload_everything'],
          description: 'list 只读体检；reload_one 单包重载（需 package，优先用这个）；enable/disable 启停一个包（需 package）；reload 插件全部对账（无法定位具体包时才用）；reload_everything 一键重载（插件 + 全部 MCP，最后手段）。',
        },
        package: { type: 'string', description: 'reload_one 必填：包名，例如 dsh-thinking 或 @scope/name。' },
      },
      required: ['action'],
    },
    output: TEXT_OUTPUT,
    isConcurrencySafe: () => true,
    async execute(raw, exec) {
      const action = String((raw && raw.action) || '').trim()
      const sessionId = sessionOf(exec)
      if (action === 'list') {
        const report = ghostReport(ctx)
        if (!report || report.ok === false) {
          return '体检失败：' + ((report && (report.message || report.code)) || '未知原因')
        }
        const rows = [].concat(report.ok || [], report.ghosts || [], report.unlisted || [], report.hostBuiltin || [])
        const counts = report.counts || {}
        const head = '共 ' + (counts.packages == null ? '?' : counts.packages) + ' 个包：正常 '
          + (counts.ok == null ? '-' : counts.ok) + '，幽灵 ' + (counts.ghost == null ? '-' : counts.ghost)
          + '，未登记 ' + (counts.unlisted == null ? '-' : counts.unlisted)
          + '，宿主内置 ' + (counts.hostBuiltin == null ? '-' : counts.hostBuiltin)
          + '，清单未挂载 ' + (counts.notMounted == null ? '-' : counts.notMounted)
        const lines = rows
          .filter((row) => row.verdict !== 'host-builtin')
          .sort((a, b) => String(a.package).localeCompare(String(b.package)))
          .map((row) => '- ' + row.package + '：' + row.verdict + '（条目 ' + row.entries + '，活跃 ' + row.active + '）')
        const notMounted = (report.notMounted || []).map((name) => '- ' + name + '：未挂载')
        return [head, ...lines, ...notMounted].join('\n')
      }
      if (action === 'enable' || action === 'disable') {
        const name = String((raw && raw.package) || '').trim()
        if (!name) return action + ' 需要 package（包名）'
        const result = await setPackageEnabled(ctx, name, action === 'enable')
        record(sessionId, 'lp_plugins', action, '插件' + (action === 'enable' ? '启用 ' : '停用 ') + name, result)
        return '插件' + (action === 'enable' ? '启用 ' : '停用 ') + name + '：' + describeResult(result)
      }
      if (action === 'reload') {
        const result = await run(ctx, { kind: 'profile.apply' })
        record(sessionId, 'lp_plugins', action, '插件重载（全部）', result)
        return '插件重载（全部）：' + describeResult(result)
      }
      if (action === 'reload_everything') {
        const first = await run(ctx, { kind: 'profile.apply' })
        const targets = inventory(ctx).filter((row) => row.mounted && row.phase === 'active')
        const failed = []
        let done = 0
        for (const row of targets) {
          const result = await run(ctx, { kind: 'mcp.restart', serverName: row.serverName })
          if (result && result.state === 'Committed') done += 1
          else failed.push(row.serverName)
        }
        const summary = '一键重载：插件 ' + (first.state || '-') + '，MCP ' + done + '/' + targets.length
          + (failed.length ? '，失败 ' + failed.join('、') : '')
        record(sessionId, 'lp_plugins', action, summary, { state: first.state === 'Committed' && failed.length === 0 ? 'Committed' : 'Failed', ok: true })
        return summary
      }
      if (action === 'reload_one') {
        const name = String((raw && raw.package) || '').trim()
        if (!name) return 'reload_one 需要 package（包名）'
        const result = await run(ctx, { kind: 'profile.reload', package: name })
        record(sessionId, 'lp_plugins', action, '插件重载 ' + name, result)
        return '插件重载 ' + name + '：' + describeResult(result)
      }
      return 'action 只能是 list / reload / reload_one / reload_everything'
    },
  }
}

function mcpTool(ctx) {
  return {
    name: 'lp_mcp',
    description: '查看与管理 DSH 的 MCP 服务器（dsh-livepatch，写操作会立刻对账生效）。' + HINT
      + ' 优先级：能定位到具体服务器时一律用 restart 只重启那一台；restart_all 只在用户明确要求全部重启时用。'
      + ' action=list 列全部服务器；restart 重启一台（serverName）；'
      + 'save 新增或覆盖一台（serverName 必填，stdio 给 command/args，http 给 url）；'
      + 'enable / disable 启停一台；delete 删除一台。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'restart', 'save', 'enable', 'disable', 'delete', 'tools', 'disable_tool', 'enable_tool', 'restart_all'],
          description: '要执行的动作。restart 只重启指定的一台（优先）；restart_all 重启全部，仅用户明确要求时用。',
        },
        serverName: { type: 'string', description: '服务器名（restart / save / enable / disable / delete 必填）。' },
        command: { type: 'string', description: 'stdio 命令（save 时用）。' },
        args: { type: 'array', items: { type: 'string' }, description: 'stdio 参数数组（save 时用）。' },
        url: { type: 'string', description: 'http 服务器地址（save 时用；给了 url 就走 http）。' },
        env: { type: 'object', additionalProperties: { type: 'string' }, description: 'stdio 环境变量（save 时可选）。' },
      },
      required: ['action'],
    },
    output: TEXT_OUTPUT,
    isConcurrencySafe: () => true,
    async execute(raw, exec) {
      const action = String((raw && raw.action) || '').trim()
      const sessionId = sessionOf(exec)
      const serverName = String((raw && raw.serverName) || '').trim()
      if (action === 'list') {
        const rows = inventory(ctx)
        if (!rows.length) return '当前没有 MCP 服务器'
        return rows.map((row) => '- ' + row.serverName + '：' + (row.mounted ? (row.phase || '已挂载') : '未挂载')
          + '，' + row.transport + '，工具 ' + (row.toolCount == null ? '-' : row.toolCount)
          + (row.managed ? '' : '（只读）')).join('\n')
      }
      if (action === 'tools') {
        if (!serverName) return 'tools 需要 serverName'
        const names = toolNames(ctx, serverName)
        if (!names.length) return serverName + ' 没有已注册的工具'
        const disabled = new Set(disabledToolsOf(serverName))
        return names.map((tool) => '- ' + tool + (disabled.has(tool) ? '（已停用）' : '')).join('\n')
      }
      if (action === 'disable_tool' || action === 'enable_tool') {
        const toolName = String((raw && raw.toolName) || '').trim()
        if (!serverName || !toolName) return action + ' 需要 serverName 和 toolName'
        setToolDisabled(serverName, toolName, action === 'disable_tool')
        record(sessionId, 'lp_mcp', action, 'MCP 工具 ' + serverName + '.' + toolName, { state: 'Committed', ok: true })
        return 'MCP 工具 ' + serverName + '.' + toolName + (action === 'disable_tool' ? ' 已停用' : ' 已启用')
      }
      if (action === 'restart_all') {
        const targets = inventory(ctx).filter((row) => row.mounted && row.phase === 'active')
        if (!targets.length) return '没有可重启的 MCP 服务器'
        const failed = []
        let done = 0
        for (const row of targets) {
          const result = await run(ctx, { kind: 'mcp.restart', serverName: row.serverName })
          if (result && result.state === 'Committed') done += 1
          else failed.push(row.serverName)
        }