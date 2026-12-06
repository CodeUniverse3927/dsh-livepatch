// 只会用到一个 YAML 模块：读补丁层。写回是 patch.js 自己做文本发射，
// 所以这里只需 load + 一个能认 !!js 标签的 schema。
import * as yaml from '../vendor/js-yaml/dist/js-yaml.mjs'

/** !!js 标量保留原文，绝不当普通字符串改写。 */
function jsScalar(tag) {
  return new yaml.Type(tag, {
    kind: 'scalar',
    resolve: (data) => typeof data === 'string',
    construct: (data) => ({ __jsExpr: data }),
  })
}

export const schema = yaml.DEFAULT_SCHEMA.extend([
  jsScalar('tag:yaml.org,2002:js'),
  jsScalar('tag:yaml.org,2002:js/expression'),
  jsScalar('tag:yaml.org,2002:js/function'),
])

export { yaml }
