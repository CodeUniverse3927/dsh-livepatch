import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pagePath = join(here, '..', 'public', 'index.html')
/**
 * 每次请求现读文件：改 public/index.html 立刻生效，既不用重启，也不用先对账。
 * 7.5 KB 的本地读，代价可以忽略。读不到返回一句可读的错，不抛。
 */
export function pageHtml() {
  try {
    return readFileSync(pagePath, 'utf8')
  } catch {
    return '<!doctype html><meta charset="utf-8"><p>找不到 public/index.html</p>'
  }
}
