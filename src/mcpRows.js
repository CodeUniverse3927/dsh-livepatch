import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CodedError, CODE } from './contracts.js'
import { dataRoot } from './evidence.js'
import { schema, yaml } from './yamlmod.js'
import {
  MCP_CLIENT_PACKAGE, appendBlock, dropDisabledOverrides, dropOverrides,
  emitDisabledBlock, emitInsertBlock, joinTopLevel, readDocument, readPatchText,
  removeRowFromBlock, updateRowInBlock, validateDocument,
} from '../vendor/patch.js'

/** 补丁层路径：靠 profile 里自己的 junction 认出当前 profile，不猜。 */
export function patchPath() {
  const home = process.env.DSH_HOME || join(process.env.USERPROFILE || '.', '.dsh')
  const dir = join(home, 'profiles')
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      if (existsSync(join(dir, name, 'node_modules', 'dsh-livepatch'))) {
        return join(dir, name, 'cordis.patch.yml')
      }
    }
  }
  throw new CodedError(CODE.noPatch, '找不到当前 profile 的 cordis.patch.yml')
}

/** 一次读盘：文档、原文、行索引必须是同一份，否则改行会找不到所属块。 */
function open() {
  const path = patchPath()
  const text = readPatchText(path)
  const doc = readDocument(text, yaml, schema)
  const map = new Map()
  for (const row of doc.rows) {
    const serverName = row.config && row.config.serverName
    if (typeof serverName === 'string') map.set(serverName, row)
  }
  return { path, text, doc, map }
}

/** 写回前先备份原文，再校验新文档仍是一个数组。 */
function commit(path, nextText) {
  validateDocument(nextText, yaml, schema)
  const dir = join(dataRoot(), 'patch-backup')
  mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  copyFileSync(path, join(dir, 'cordis.patch.yml.' + stamp))
  writeFileSync(path, nextText, 'utf8')
}

function mustRow(map, serverName) {
  const row = map.get(serverName)
  if (row === undefined) {
    throw new CodedError(CODE.notManaged, 'MCP 服务器 ' + serverName + ' 不在用户补丁层，不能在这里改（它由其他层提供）')
  }
  return row
}

/** 只读：补丁层里有哪些服务器。 */
export function rowsByServer() {
  return open().map
}

/** 启停：写一条 disabled 覆盖，或删掉覆盖。 */
export function setEnabled(serverName, enabled) {
  const { path, text, doc, map } = open()
  const row = mustRow(map, serverName)
  const next = enabled
    ? joinTopLevel(dropDisabledOverrides(doc.parts, [row.id], yaml, schema).parts)
    : appendBlock(doc.parts, emitDisabledBlock(row.id, true))
  if (next === text) return { serverName, enabled, changed: false }
  commit(path, next)
  return { serverName, enabled, changed: true }
}

/** 新增或编辑一行。payload = { serverName, command, args, env, url }。 */
export function saveServer(payload) {
  const serverName = payload && payload.serverName
  if (typeof serverName !== 'string' || serverName === '') {
    throw new CodedError(CODE.badParams, 'serverName 必填')
  }
  const config = { serverName }
  if (typeof payload.url === 'string' && payload.url !== '') {
    config.transport = 'http'
    config.url = payload.url
  } else {
    if (typeof payload.command !== 'string' || payload.command === '') {
      throw new CodedError(CODE.badParams, 'stdio 服务器需要 command')
    }
    config.transport = 'stdio'
    config.command = payload.command
    if (Array.isArray(payload.args) && payload.args.length > 0) config.args = payload.args
    if (payload.env && typeof payload.env === 'object') config.env = payload.env
  }
  const { path, doc, map } = open()
  const existing = map.get(serverName)
  if (existing === undefined) {
    const id = 'mcp-' + serverName
    commit(path, appendBlock(doc.parts, emitInsertBlock([{ id, name: MCP_CLIENT_PACKAGE, config }])))
    return { serverName, id, created: true }
  }
  commit(path, joinTopLevel(updateRowInBlockParts(doc, existing, config)))
  return { serverName, id: existing.id, created: false }
}

function updateRowInBlockParts(doc, existing, config) {
  const text = updateRowInBlock(doc.parts, existing, { config }, yaml, schema)
  return readDocument(text, yaml, schema).parts
}

/** 删除一行，连同它名下的覆盖行。 */
export function removeServer(serverName) {
  const { path, doc, map } = open()
  const row = mustRow(map, serverName)
  const removed = removeRowFromBlock(doc.parts, row, yaml, schema)
  const after = readDocument(removed.text, yaml, schema)
  commit(path, joinTopLevel(dropOverrides(after.parts, [row.id], yaml, schema).parts))
  return { serverName, id: row.id, blockRemoved: removed.blockRemoved }
}
