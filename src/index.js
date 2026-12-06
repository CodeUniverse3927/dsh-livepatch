import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { CODE, VERSION } from './contracts.js'
import { dataRoot, record } from './evidence.js'
import { isLocal, readJson, sendJson } from './http.js'
import { listServers } from './mcp.js'
import { inventory, runManage } from './mcpManage.js'
import { pageHtml } from './ui.js'
import { run } from './orchestrator.js'
import { getHmr } from './profile.js'
import { ghostReport } from './ghost.js'
import { clearUiReload, getDiag, listActivity, pendingUiReload, setDiag } from './activity.js'
import { mountTools, registeredTools } from './tools.js'

export const name = 'dsh-livepatch'
export const inject = ['tools']

const API = '/dsh-livepatch/api'

/** 三级一键关：config.enabled=false / DSH_HOTSWAP=off / 落盘 off 文件。 */
function isEnabled(cfg) {
  if (cfg && cfg.enabled === false) return false
  if (process.env.DSH_HOTSWAP === 'off') return false
  try {
    return !existsSync(dataRoot() + '/off')
  } catch {
    return true
  }
}

/** 路由前置门：本机 / 方法 / 开关，任一不过就 Refused 且不落锁。 */
function guard(req, res, cfg, method) {
  if (!isLocal(req)) {
    sendJson(res, 403, { ok: false, state: 'Refused', code: CODE.notLocal, message: '只接受本机请求' })
    return false
  }
  if (req.method !== method) {
    sendJson(res, 405, { ok: false, state: 'Refused', code: CODE.badMethod, message: '只支持 ' + method })
    return false
  }
  if (!isEnabled(cfg)) {
    sendJson(res, 200, { ok: false, state: 'Refused', code: CODE.disabled, message: '热生效已关闭' })
    return false
  }
  return true
}

function bindEffect(hostCtx, fn) {
  if (hostCtx && typeof hostCtx.effect === 'function') return hostCtx.effect(fn)
  return fn()
}

/** loader 存在性：服务器数为 0 时也要能区分“没 loader”和“没配置”。 */
function hasLoader(ctx) {
  try {
    const loader = typeof ctx.get === 'function' ? ctx.get('loader') : undefined
    return Boolean(loader && typeof loader.entries === 'function')
  } catch {
    return false
  }
}

function routes(ctx, cfg) {
  return [
    ['/status', 'GET', (req, res) => {
      const servers = listServers(ctx)
      sendJson(res, 200, {
        ok: true, version: VERSION, enabled: isEnabled(cfg), dataDir: dataRoot(), api: API,
        hmrAvailable: Boolean(getHmr(ctx)), loaderAvailable: hasLoader(ctx), serverCount: servers.length,
      })
    }],
    ['/servers', 'GET', (req, res) => {
      sendJson(res, 200, { ok: true, servers: listServers(ctx) })
    }],
    ['/profile/ghosts', 'GET', (req, res) => {
      try {
        sendJson(res, 200, ghostReport(ctx))
      } catch (error) {
        sendJson(res, 200, { ok: false, code: CODE.badParams, message: '体检失败: ' + String((error && error.message) || error) })
      }
    }],
    ['/tools', 'GET', (req, res) => {
      sendJson(res, 200, { ok: true, tools: registeredTools() })
    }],
    ['/activity', 'GET', (req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      sendJson(res, 200, { ok: true, items: listActivity({ sessionId: url.searchParams.get('session') || '' }) })
    }],
    ['/ui/dom', 'GET', (req, res) => {
      sendJson(res, 200, { ok: true, diag: getDiag() })
    }],
    ['/ui/dom-report', 'POST', async (req, res) => {
      const body = await readJson(req)
      setDiag(body)
      sendJson(res, 200, { ok: true })
    }],
    ['/ui/pending', 'GET', (req, res) => {
      const pending = pendingUiReload()
      sendJson(res, 200, { ok: true, pending: Boolean(pending), at: pending ? pending.at : null })
    }],
    ['/ui/clear', 'POST', (req, res) => {
      clearUiReload()
      sendJson(res, 200, { ok: true })
    }],
    ['/version', 'GET', (req, res) => {
      // 客户端包指纹：页面拿它和自己启动时的值比，不同就提示「有新版本，点刷新」。
      try {
        const clientFile = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'client.js')
        const raw = readFileSync(clientFile)
        sendJson(res, 200, {
          ok: true,
          clientHash: createHash('sha256').update(raw).digest('hex').slice(0, 12),
          clientBytes: raw.length,
        })
      } catch (error) {
        sendJson(res, 200, { ok: false, code: CODE.badParams, message: '读不到 client.js: ' + String((error && error.message) || error) })
      }
    }],
    ['/profile/apply', 'POST', async (req, res) => {
      sendJson(res, 200, await run(ctx, { kind: 'profile.apply' }))
    }],
    ['/profile/reload', 'POST', async (req, res) => {
      const body = await readJson(req)
      sendJson(res, 200, await run(ctx, { kind: 'profile.reload', package: body.package }))
    }],
    ['/mcp/restart', 'POST', async (req, res) => {
      const body = await readJson(req)
      sendJson(res, 200, await run(ctx, { kind: 'mcp.restart', serverName: body.serverName }))
    }],
    ['/mcp/inventory', 'GET', (req, res) => {
      sendJson(res, 200, { ok: true, inventory: inventory(ctx) })
    }],
    ['/mcp/enable', 'POST', async (req, res) => {
      const body = await readJson(req)
      sendJson(res, 200, await runManage(ctx, { op: 'enable', serverName: body.serverName }))
    }],
    ['/mcp/disable', 'POST', async (req, res) => {
      const body = await readJson(req)
      sendJson(res, 200, await runManage(ctx, { op: 'disable', serverName: body.serverName }))
    }],
    ['/mcp/save', 'POST', async (req, res) => {
      const body = await readJson(req)
      sendJson(res, 200, await runManage(ctx, { op: 'save', payload: body }))
    }],
    ['/mcp/delete', 'POST', async (req, res) => {
      const body = await readJson(req)
      sendJson(res, 200, await runManage(ctx, { op: 'delete', serverName: body.serverName }))
    }],
  ]
}

function mount(ctx, cfg) {
  const register = (hostCtx, webServer) => {
    // 面板：整页 HTML，页面自己调 /api/*，这里不碰任何配置。
    for (const path of ['/dsh-livepatch', '/dsh-livepatch/', '/dsh-livepatch/index.html']) {
      bindEffect(hostCtx, () => webServer.register({
        kind: 'exact',
        path,
        handler: (req, res) => {
          if (!isLocal(req)) return sendJson(res, 403, { ok: false, error: '只接受本机请求' })
          if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: '只支持 GET' })
          try {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
            res.end(pageHtml())
          } catch {
            sendJson(res, 500, { ok: false, error: '页面渲染失败' })
          }
        },
      }), 'dsh-livepatch: ui')
    }

    for (const [path, method, handler] of routes(ctx, cfg)) {
      // 单条注册失败（例如旧实例的路由尚未释放、同路径重复）不得中断后续路由
      try {
        bindEffect(hostCtx, () => webServer.register({
          kind: 'exact',
          path: API + path,
          handler: (req, res) => {
            if (!guard(req, res, cfg, method)) return
            return handler(req, res)
          },
        }), 'dsh-livepatch: ' + path)
      } catch (error) {
        record('error', { module: 'routes', message: API + path + ' 注册失败: ' + String((error && error.message) || error) })
      }
    }
  }

  const direct = typeof ctx.get === 'function' ? ctx.get('webServer') : undefined
  if (direct && typeof direct.register === 'function') {
    register(ctx, direct)
    return
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (hostCtx) => {
      const ws = hostCtx && (hostCtx.webServer || (typeof hostCtx.get === 'function' ? hostCtx.get('webServer') : undefined))
      if (!ws || typeof ws.register !== 'function') return
      register(hostCtx, ws)
    })
  }
}

export function apply(ctx, config = {}) {
  const cfg = config && typeof config === 'object' ? config : {}
  record('boot', { version: VERSION, enabled: isEnabled(cfg), pid: process.pid })
  try {
    mount(ctx, cfg)
  } catch (error) {
    record('error', { module: 'routes', message: String((error && error.message) || error) })
  }
  try {
    mountTools(ctx)
  } catch (error) {
    record('error', { module: 'tools', message: String((error && error.message) || error) })
  }
}
