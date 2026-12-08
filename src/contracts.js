export const VERSION = '1.1.2'

export const CODE = {
  disabled: 'HS-E001',
  notLocal: 'HS-E002',
  badMethod: 'HS-E003',
  noHmr: 'HS-E101',
  reconcileFailed: 'HS-E102',
  busy: 'HS-E103',
  timeout: 'HS-E104',
  noLoader: 'HS-E201',
  notMounted: 'HS-E202',
  emptyAfter: 'HS-E203',
  restartTimeout: 'HS-E204',
  badParams: 'HS-E301',
  noPatch: 'HS-E205',
  notManaged: 'HS-E206',
}

const REFUSED = new Set([CODE.disabled, CODE.notLocal, CODE.badMethod, CODE.busy, CODE.badParams])

/** 带错误码的拒绝/失败，只有这一种抛出物。 */
export class CodedError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'CodedError'
    this.code = code
  }
}

/** 码决定 state：拒绝类走 Refused，其余走 Failed。 */
export function stateForCode(code) {
  return REFUSED.has(code) ? 'Refused' : 'Failed'
}

/** 结果形状：字段固定，没有可选的模糊地带。 */
export function makeResult(base) {
  const state = base.state
  return {
    ok: state === 'Committed',
    state,
    opId: base.opId ?? null,
    kind: base.kind ?? null,
    elapsedMs: base.elapsedMs ?? 0,
    changed: base.changed ?? {},
    pending: base.pending ?? [],
    restartReason: base.restartReason ?? null,
    code: base.code ?? null,
    message: base.message ?? null,
  }
}
