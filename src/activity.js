/**
 * 本轮热加载痕迹：最近若干次操作 + 「UI 需整页刷新」排队标记。
 * 只存内存，进程重启即清空；供会话页小字与 /activity、/ui/* 接口读取。
 */
const MAX_ITEMS = 40
const items = []
let uiReload = null
