# dsh-livepatch

> 改完插件、UI 或 MCP 配置，**不重启 DSH 就生效**。所有能力同时做成模型可直接调用的工具，并在一行小字里报告这一轮到底重载了什么、成没成。

- 版本：**1.0.0**（首个正式版）
- 运行环境：DSH >= 0.2.2-rc.3，Node >= 22
- 零外部依赖（js-yaml 已随包 vendor），客户端手写、无构建步骤
- 作者：COSMOS

---

## 它解决什么

DSH 的插件/配置改动传统上要「改文件 → 重启进程」才生效。长会话里重启代价很大：上下文、正在跑的任务、面板状态全断。

dsh-livepatch 把「重启」拆成几件能在运行中完成的事：

| 层 | 做法 | 结果 |
| --- | --- | --- |
| 插件代码 | 清掉该包的 ESM 模块缓存（`loader.internal.loadCache`）再让 loader 重新导入 | 改完源码立即生效，不用重启进程 |
| 插件清单 | 调宿主 `hmr.reconcileProfile()` 对账 | 清单/补丁层改动一次请求生效 |
| 插件启停 | `entry.update({ disabled })` | 运行中卸载/装载单个插件 |
| MCP 服务器 | 取 loader 条目重连 | 改配置或挂死后就地重连 |
| 浏览器 UI | 排一次「本回合结束后整页刷新」 | 新 client.js 落到正在用的页面 |

每次写操作都留证据（`evidence/<opId>.json` + `journal.jsonl` 一行一操作），并给出 `Committed / RestartRequired / Refused / Failed` 的明确状态，**不猜「应该成功了」**。

---

## 给模型用的三个工具

宿主启动后自动注册，模型可直接调用，不需要用户去面板点按钮。

### `lp_plugins` —— 插件

| action | 作用 |
| --- | --- |
| `list` | 列出每个包的状态：正常 / 幽灵 / 未登记 / 宿主内置 / 未挂载，附条目数与活跃数 |
| `reload_one` | **单包**重载（需 `package`）：先逐出该包的 ESM 缓存，再重载这一个包 |
| `reload` | 全量对账（只逐出磁盘有变化的包） |
| `enable` / `disable` | 运行中启停一个包（需 `package`） |
| `reload_everything` | 插件 + 全部 MCP 一键重载（最后手段） |

### `lp_mcp` —— MCP 服务器

| action | 作用 |
| --- | --- |
| `list` | 全部服务器与连接状态、工具数 |
| `restart` | 重启指定一台（`serverName`） |
| `save` | 新增或覆盖一台（stdin：`command`/`args`；http：`url`） |
| `enable` / `disable` / `delete` | 启停、删除一台 |
| `tools` | 列出某台已注册的工具（被禁用的会标出来） |
| `disable_tool` / `enable_tool` | **逐工具禁用**（用 `ctx.tools.guard` 拦截 `mcp__server__tool`），名单落盘、重启仍生效 |
| `restart_all` | 重启全部已连接的（最后手段） |

### `lp_ui_reload`

排一次「本回合结束后自动整页刷新」。改过 `client.js` 后调用它即可，不需要用户手动刷新。

> 工具描述里都写明了优先级：能定位到具体包/服务器时用 `reload_one` / `restart`，全量只作最后手段；并且不要在回复里让用户去面板点按钮。

---

## 面板

会话页顶部「热加载」标签（`conversation.view`，order 40），两个页签：

- **插件**：按包名排序，每行状态徽章（正常/幽灵/未登记/宿主内置/未挂载）+ 条目摘要 + 「重载」按钮；顶部统计卡与按包名过滤，默认隐藏 209 个宿主内置包。
- **MCP**：搜索/筛选、服务器表格（传输/命令/状态/工具数/操作：重连、启停、编辑、删除），新增表单支持**粘贴 JSON 自动填入**（`mcpServers` / `servers` / 顶层映射三种写法，解析填入或批量添加），以及**导出 JSON**。

顶栏：一键重载、插件重载（全部）、MCP 重启（全部）、UI 重载、当前版本号。

---

## 本轮小字

只要这一轮调用过上面任一工具，回复下方会出现一行：

```
热加载：插件重载（全部）· Committed · 14:32；UI 整页刷新已排队 · Queued · 14:33
```

- 数据源 `/api/activity`，窗口 15 分钟、最多 3 条；
- 只显示在最新一条回复下方；
- 界面上能看到的调用记录与工具返回一致，成没成一眼可查。

---

## 安装

### A. 本地 link（开发/自用，推荐）

```bash
git clone <repo-url> ~/.dsh/plugins/dsh-livepatch

# Windows：建 junction；Linux/macOS：ln -s
powershell -c "New-Item -ItemType Junction -Path $env:USERPROFILE\.dsh\profiles\desktop\node_modules\dsh-livepatch -Target $env:USERPROFILE\.dsh\plugins\dsh-livepatch"
```

再把包名写进 profile 的 `package.json`：

```json
{
  "dependencies": { "dsh-livepatch": "link:C:/Users/<you>/.dsh/plugins/dsh-livepatch" },
  "dsh": { "profile": { "bundles": [ "dsh-livepatch" ] } }
}
```

然后 `pnpm install`（在 profile 目录）并重启一次 DSH。

### B. 从 tgz 安装

```bash
pnpm pack            # 生成 dsh-livepatch-1.0.0.tgz
dsh plugin --profile desktop add ./dsh-livepatch-1.0.0.tgz
```

重启后生效。

---

## 数据与状态

| 路径 | 内容 |
| --- | --- |
| `~/.dsh/livepatch/journal.jsonl` | 一行一操作（时间、opId、kind、state、耗时） |
| `~/.dsh/livepatch/evidence/<opId>.json` | 每次操作的请求与结果全文 |
| `~/.dsh/livepatch/disabled-tools.json` | 被逐工具禁用的 MCP 工具名单 |
| `~/.dsh/livepatch/off` | 存在即整体关闭写操作 |

## HTTP 接口（本机 only）

`/dsh-livepatch/api` 前缀：

- 只读：`status`、`servers`、`tools`、`activity`、`version`、`ui/dom`、`ui/pending`、`profile/ghosts`
- 写入：`profile/apply`、`profile/reload`、`mcp/restart`、`mcp/save`、`mcp/enable`、`mcp/disable`、`mcp/delete`、`ui/clear`、`ui/dom-report`

所有写接口受三级总开关约束（配置 `enabled:false` / 环境变量 `DSH_LIVEPATCH=off` / 落盘 off 文件，任一生效即全关），且只接受本机请求。

---

## 安全边界与保护

- **保护名单**：`webserver`、`web*`、`modules`、`connection`、`api-gateway`、`api-remotes`、`typert*`、`client-runtime`、`client-hmr`、`hmr`、`cordis-client-runner` 这些界面赖以生存的条目不允许重载/启停，尝试会直接返回 `Refused` 并列出名单。
- **自身不参与代码逐出**：正在执行重载的模块不能中途被换掉，所以 `dsh-livepatch` 自己的代码改动仍需重启一次。
- **写操作串行**：全局锁 + 证据落盘，并发会返回 busy 而不是排队。

## 已知限制

1. **插件代码逐出对「子模块」依赖 Node 的 `loader.internal.loadCache`**——宿主若不暴露它，会退回普通重载并如实报告。
2. **MCP 的 on-demand（按需连接）档未实现**：宿主内置的 `@deepseek-ai/dsh-mcp-client` 配置 schema 只有 `serverName/transport/command/args/env/url`，要做「不连接也能调用」必须自建 MCP 客户端代理，属另一层工程。现在提供的是「逐工具禁用」这一半。
3. **整页刷新依赖页面侧的轮询**：如果页面停留在极旧版本（没有轮询那段代码），自动刷新不会触发，需要手动刷新一次。
4. **浏览器 UI 不重载自己**：改 `client.js` 必须整页刷新（工具 `lp_ui_reload` 就是干这个的）。

## 许可

MIT