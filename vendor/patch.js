/**
 * dsh-mcp-manager-plus — profile patch-layer reader/writer.
 *
 * A profile composes its plugin tree from bundle patch layers plus the user's
 * own layer at `$DSH_HOME/profiles/<profile>/cordis.patch.yml`. That file is a
 * top-level YAML array of loader patch entries; a user-added MCP server is one
 * of them:
 *
 *     - insert:
 *         - id: mcp-github
 *           name: '@deepseek-ai/dsh-mcp-client'
 *           config: { serverName: github, transport: stdio, ... }
 *
 * Turning a row off is a sibling entry (`- id: mcp-github` + `disabled: true`),
 * which is how the patch dialect expresses "off" for a row any layer inserted.
 * Both shapes therefore live in one file, and this module owns reading and
 * rewriting them without disturbing anything else in it.
 *
 * Two properties matter more than anything here:
 *
 * 1. **Never brick the boot.** Every candidate document is re-parsed as a
 *    top-level array before it is written; a document that does not parse is
 *    refused rather than committed.
 * 2. **Never touch what it does not own.** The file is hand-written by users.
 *    Comments, unrelated rows and unknown keys survive a rewrite verbatim;
 *    only the exact block being changed is re-emitted.
 *
 * @module dsh-mcp-manager-plus/patch
 */

import { readFileSync } from 'node:fs';

/** The MCP bridge package a managed row mounts. */
export const MCP_CLIENT_PACKAGE = '@deepseek-ai/dsh-mcp-client';

/** Row-id prefix this plugin mints for rows it creates. */
export const ROW_ID_PREFIX = 'mcp-';

/**
 * Split a document into top-level items, preserving every line that is not
 * part of an item (the preamble comment block, and any comments or blank runs
 * that trail an item).
 *
 * An item starts at a line that opens a top-level YAML sequence entry
 * (`- …`) or a top-level flow collection (`[]`, `[ ]`). Everything from that
 * line up to the line before the next start belongs to the item, so comments
 * written above a row stay with that row when it is rewritten.
 *
 * A bare empty-list placeholder is marked, not treated as an ordinary item:
 * the shipped profile template ships one, and keeping it alongside a real row
 * would put TWO top-level documents in one file (invalid YAML).
 *
 * @param text - raw file text.
 * @returns `{ eol, preamble, items, placeholder }`.
 */
export function splitTopLevel(text) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/u);
  // A trailing newline produces one empty final element; keep it out of the
  // model and re-add it on join so round-trips are byte-stable.
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();

  const starts = [];
  let placeholderIndex = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^-(?:[ \t]|$)/u.test(line)) starts.push(index);
    else if (/^\[[^\]]*\][ \t]*(?:#.*)?$/u.test(line)) placeholderIndex = index;
  }
  // The placeholder is never kept as content: it is either the sole document
  // body (re-emitted by joinTopLevel) or replaced by the first real row.
  if (starts.length === 0) {
    const preamble = placeholderIndex === -1 ? lines : lines.filter((_, i) => i !== placeholderIndex);
    return { eol, preamble, items: [], placeholder: placeholderIndex !== -1 };
  }

  const items = [];
  for (let index = 0; index < starts.length; index += 1) {
    const from = starts[index];
    const to = index + 1 < starts.length ? starts[index + 1] : lines.length;
    items.push({ lines: lines.slice(from, to) });
  }
  const firstStart = starts[0];
  const preambleSource = firstStart > 0 ? lines.slice(0, firstStart) : [];
  return {
    eol,
    preamble: preambleSource.filter((_, i) => i !== placeholderIndex),
    items,
    placeholder: placeholderIndex !== -1,
  };
}

/**
 * Reassemble a document from its parts. An empty-list placeholder is emitted
 * only when the document has no items, because a comment-only file is not a
 * top-level array and the loader refuses to boot such a profile.
 * @param parts - `{ eol, preamble, items }`.
 * @returns file text ending in a newline.
 */
export function joinTopLevel(parts) {
  const { eol, preamble, items } = parts;
  const chunks = [];
  if (preamble.length > 0) chunks.push(preamble.join(eol));
  let wroteItem = false;
  for (const item of items) {
    const body = item.lines.join(eol);
    if (body.trim() === '') continue;
    chunks.push(body);
    wroteItem = true;
  }
  if (!wroteItem) chunks.push('[]');
  let text = chunks.join(eol);
  if (text.trim() === '') return `[]${eol}`;
  if (!text.endsWith(eol)) text += eol;
  return text;
}

/** Text of one item. */
export function itemText(item, eol) {
  return item.lines.join(eol);
}

/**
 * Parse one item as a single-element loader patch list.
 * @param text - the item's text.
 * @param yaml - the `js-yaml` module.
 * @param schema - the entry-list schema (with the `!!js` tag).
 * @returns the patch row, or null when the item is not one.
 */
export function parseItem(text, yaml, schema) {
  const trimmed = text.trim();
  if (trimmed === '' || /^\[[^\]]*\]$/u.test(trimmed)) return null;
  try {
    const parsed = yaml.load(trimmed, { schema });
    if (!Array.isArray(parsed) || parsed.length !== 1) return null;
    const row = parsed[0];
    if (row === null || typeof row !== 'object' || Array.isArray(row)) return null;
    return row;
  } catch {
    return null;
  }
}

/**
 * Validate a candidate document before it is written.
 * @param text - candidate content.
 * @param yaml - the `js-yaml` module.
 * @param schema - the entry-list schema.
 * @returns an error message, or null when the document is a valid patch list.
 */
export function validateDocument(text, yaml, schema) {
  const stripped = text.replace(/^[ \t]*#.*$/gmu, '').trim();
  if (stripped === '' || stripped === '[]' || stripped === '[ ]') return null;
  try {
    const parsed = yaml.load(text, { schema });
    if (parsed === null || parsed === undefined) return null;
    if (!Array.isArray(parsed)) return '补丁层必须是顶层 YAML 数组';
    for (const row of parsed) {
      if (row === null || typeof row !== 'object' || Array.isArray(row)) {
        return '补丁层的每个条目都必须是 YAML 映射';
      }
    }
    return null;
  } catch (error) {
    return `补丁层解析失败：${String(error?.reason ?? error?.message ?? error)}`;
  }
}

// ── YAML emission ───────────────────────────────────────────────────────────

/**
 * Whether a value is a `!!js` expression node, as the entry-list dialect's
 * schema constructs it. Such a value is a scalar on the wire, not a nested
 * mapping, so it must be handed back to the file with its tag intact — writing
 * it as an ordinary mapping would turn a dynamic expression into a literal
 * object and silently change what the row configures.
 * @param value - any config value.
 * @returns true for an expression node.
 */
export function isJsExprValue(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.__jsExpr === 'string' &&
    Object.keys(value).length === 1
  );
}

/**
 * YAML scalar for a value — JSON strings are valid YAML double-quoted scalars.
 * A `!!js` expression node round-trips as its tagged scalar; an expression
 * containing a newline becomes a block scalar, which is the only form the
 * dialect can carry one in.
 */
export function scalar(value) {
  if (isJsExprValue(value)) {
    const expr = value.__jsExpr;
    if (expr.includes('\n')) return `!!js |-\n${expr}`;
    return `!!js ${expr}`;