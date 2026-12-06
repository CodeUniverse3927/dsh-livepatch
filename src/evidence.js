import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

const LOCK_STALE_MS = 60_000

export function dataRoot() {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(home, 'livepatch')
}

function ensureDir(path) {
  mkdirSync(path, { recursive: true })
}

/** 一行流水；写不上只丢这一条，不影响操作本身。 */
export function record(event, payload) {
  try {
    ensureDir(dataRoot())
    const line = JSON.stringify(Object.assign({ at: new Date().toISOString(), event }, payload))
    appendFileSync(join(dataRoot(), 'journal.jsonl'), line + '\n', 'utf8')
  } catch {
    /* 流水失败不阻断 */
  }
}

/** 一份证据，文件名就是 opId。 */
export function saveEvidence(opId, body) {
  try {
    const dir = join(dataRoot(), 'evidence')
    ensureDir(dir)
    writeFileSync(join(dir, opId + '.json'), JSON.stringify(body, null, 2), 'utf8')
    return true
  } catch {
    return false
  }
}

function lockPath() {
  return join(dataRoot(), '.lock')
}

/** 取锁：已存在且未过期就忙；过期（进程被杀）就当无主锁接管。 */
export function acquireLock(opId, kind) {
  ensureDir(dataRoot())
  const path = lockPath()
  if (existsSync(path)) {
    let held = null
    try {
      held = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      held = null
    }
    const at = held && typeof held.at === 'number' ? held.at : 0
    if (held !== null && Date.now() - at < LOCK_STALE_MS) {
      return { ok: false, holder: held }
    }
  }
  writeFileSync(path, JSON.stringify({ opId, kind, pid: process.pid, at: Date.now() }), 'utf8')
  return { ok: true, holder: null }
}

export function releaseLock() {
  try {
    unlinkSync(lockPath())
  } catch {
    /* 已不在就是已释放 */
  }
}
