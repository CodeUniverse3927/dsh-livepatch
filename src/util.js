import { CodedError } from './contracts.js'

/** 超时即抛带码错误；不吞原异常。 */
/** 条目的 options.name 可能是子路径，归一到包名；内部 id（带冒号）不是包，返回 null。 */
export function packageOf(name) {
  if (typeof name !== 'string' || name === '' || name.includes(':')) return null
  const parts = name.split('/')
  return name.charAt(0) === '@' ? parts.slice(0, 2).join('/') : parts[0]
}

export function withTimeout(promise, ms, code, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new CodedError(code, message)), ms)
    Promise.resolve(promise).then(
      (value) => { clearTimeout(timer); resolve(value) },
      (error) => { clearTimeout(timer); reject(error) },
    )
  })
}
