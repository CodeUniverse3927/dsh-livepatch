/**
 * 本轮热加载痕迹：最近若干次操作 + 「UI 需整页刷新」排队标记。
 * 只存内存，进程重启即清空；供会话页小字与 /activity、/ui/* 接口读取。
 */
const MAX_ITEMS = 40
const items = []
let uiReload = null

/** 记一条操作（工具调用或面板点击）。 */
export function noteActivity(entry) {
  const row = { at: Date.now(), ...entry }
  items.push(row)
  if (items.length > MAX_ITEMS) items.splice(0, items.length - MAX_ITEMS)
  return row
}

/** 取窗口内的记录；给 sessionId 时只取本会话（无会话归属的全局记录仍保留）。 */
export function listActivity({ sessionId = '', windowMs = 15 * 60 * 1000 } = {}) {
  const now = Date.now()
  return items.filter((row) => {
    if (now - row.at > windowMs) return false
    if (sessionId && row.sessionId && row.sessionId !== sessionId) return false
    return true
  })
}

/** 排一次「本回合结束后整页刷新」。 */
export function markUiReload(info = {}) {
  uiReload = { at: Date.now(), ...info }
}

/** 取排队标记；超过 ttl 自动作废。 */
export function pendingUiReload(ttlMs = 5 * 60 * 1000) {
  if (!uiReload) return null
  if (Date.now() - uiReload.at > ttlMs) {
    uiReload = null
    return null
  }
  return uiReload
}

export function clearUiReload() {
  uiReload = null
}
let diagSnapshot = null

/** 客户端上报的 DOM 诊断快照（只留最近一次）。 */
export function setDiag(value) {
  diagSnapshot = value
}

export function getDiag() {
  return diagSnapshot
}
