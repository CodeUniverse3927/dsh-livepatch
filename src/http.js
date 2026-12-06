const MAX_BODY_BYTES = 64 * 1024

/** 只接受本机请求（127./::1）。 */
export function isLocal(req) {
  const addr = req && req.socket && req.socket.remoteAddress
  return typeof addr === 'string' && /^(::1|127\.|::ffff:127\.)/.test(addr)
}

export function sendJson(res, code, body) {
  try {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(body))
  } catch {
    /* 客户端提前断开 */
  }
}

/** 有上限的 JSON body；坏 body 与超限都当空对象，绝不抛。 */
export function readJson(req) {
  return new Promise((resolve) => {
    let size = 0
    let done = false
    const chunks = []
    const finish = (value) => {
      if (done) return
      done = true
      resolve(value)
    }
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        chunks.length = 0
        return finish({})
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) return finish({})
      try {
        finish(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        finish({})
      }
    })
    req.on('error', () => finish({}))
  })
}
