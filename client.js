// dsh-livepatch 客户端面板：手写模块，无构建步骤。
// 宿主约定：window.__ModuleLoader__.load({ id, factory })；factory 只能 require 宿主已注入的模块（此处仅 react）。
// 三个视图：MCP 服务器 / 插件体检 / 说明。所有写操作只走 /dsh-livepatch/api/*。
window.__ModuleLoader__.load({
  id: 'dsh-livepatch',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;
    const API = '/dsh-livepatch/api';

    const CSS = `.lp-root{--lp-line:rgba(128,128,128,.28);--lp-faint:rgba(128,128,128,.08);--lp-soft:rgba(128,128,128,.16);--lp-ok:#2e8f63;--lp-warn:#c07a2c;--lp-bad:#c0392b;--lp-mono:11.5px/1.45 ui-monospace,Consolas,"Cascadia Mono",monospace;height:100%;overflow:auto;padding:20px 24px 44px;font:13px/1.6 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:inherit}
.lp-root *{box-sizing:border-box}
.lp-h1{font-size:15.5px;font-weight:650;margin:0}
.lp-sub{font-size:11.5px;opacity:.6}
.lp-badge{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;padding:2px 9px;border:1px solid var(--lp-line);border-radius:999px;white-space:nowrap}
.lp-dot{width:6px;height:6px;border-radius:50%;background:currentColor;display:inline-block;flex:none}
.lp-tabs{display:flex;gap:2px;border-bottom:1px solid var(--lp-line);margin:6px 0 16px}
.lp-tab{font:inherit;font-size:12.5px;padding:8px 14px;border:0;border-bottom:2px solid transparent;background:none;color:inherit;opacity:.6;cursor:pointer}
.lp-tab:hover{opacity:.85}
.lp-tab.on{opacity:1;border-bottom-color:currentColor;font-weight:600}
.lp-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
.lp-runbar{display:flex;flex-direction:column;gap:8px;align-items:flex-start;margin-bottom:12px}
.lp-btn{font:inherit;font-size:12.5px;padding:5px 11px;border:1px solid var(--lp-line);border-radius:7px;background:none;color:inherit;cursor:pointer;white-space:nowrap}
.lp-btn:hover{border-color:currentColor}
.lp-btn:disabled{opacity:.4;cursor:default}
.lp-btn.primary{border-color:currentColor;font-weight:600}
.lp-btn.danger:hover{color:var(--lp-bad);border-color:var(--lp-bad)}
.lp-btn.sm{padding:3px 9px;font-size:11.5px}
.lp-input{font:inherit;font-size:12.5px;padding:6px 9px;border:1px solid var(--lp-line);border-radius:7px;background:none;color:inherit;min-width:0}
.lp-input:focus{outline:none;border-color:currentColor}
.lp-search{flex:1 1 190px;max-width:300px}
.lp-scroll{overflow-x:auto}
.lp-table{width:100%;border-collapse:collapse;font-size:12.5px}
.lp-table th{text-align:left;font-size:11.5px;font-weight:600;opacity:.58;padding:7px 8px;border-bottom:1px solid var(--lp-line);white-space:nowrap}
.lp-table td{padding:8px;border-bottom:1px solid rgba(128,128,128,.15);vertical-align:top}
.lp-table tbody tr:hover td{background:var(--lp-faint)}
.lp-mono{font:var(--lp-mono);opacity:.7;word-break:break-all}
.lp-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:8px;margin-bottom:14px}
.lp-card{padding:10px 12px;border:1px solid var(--lp-line);border-radius:10px;background:var(--lp-faint)}
.lp-k{font-size:11px;opacity:.6}
.lp-v{font-size:19px;font-weight:650;line-height:1.25}
.lp-note{margin:10px 0;font-size:12.5px;min-height:18px;white-space:pre-wrap;word-break:break-word}
.lp-ok{color:var(--lp-ok)}.lp-warn{color:var(--lp-warn)}.lp-bad{color:var(--lp-bad)}.lp-mute{opacity:.55}
.lp-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-top:14px;padding:14px;border:1px solid var(--lp-line);border-radius:10px;background:var(--lp-faint)}
.lp-form h3{grid-column:1/-1;margin:0;font-size:12.5px;font-weight:650}
.lp-form .full{grid-column:1/-1}
.lp-field{display:flex;flex-direction:column;gap:4px;font-size:11px;opacity:.88}
.lp-empty{padding:26px 10px;text-align:center;opacity:.5;font-size:12.5px}
.lp-list{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.lp-item{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 10px;border:1px solid var(--lp-line);border-radius:8px;font-size:12.5px}
.lp-split{display:flex;gap:20px;flex-wrap:wrap}
.lp-split>div{flex:1 1 320px;min-width:0}
.lp-note-box{padding:11px 13px;border-left:3px solid var(--lp-warn);background:var(--lp-faint);border-radius:0 8px 8px 0;font-size:12.5px;white-space:pre-wrap}
.lp-about p{margin:0 0 10px;font-size:12.5px;max-width:760px}
@media (prefers-color-scheme:dark){.lp-root{--lp-ok:#57c08c;--lp-warn:#e0a662;--lp-bad:#e07a6b}}
[data-theme="dark"] .lp-root,.dark .lp-root{--lp-ok:#57c08c;--lp-warn:#e0a662;--lp-bad:#e07a6b}`;

    // ---------- 接口 ----------
    function call(path, body) {
      const init = body === undefined
        ? { method: 'GET' }
        : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
      return fetch(API + path, init).then((r) => r.json());
    }

    // ---------- 文案 ----------
    const TONES = {
      ok: 'lp-ok', warn: 'lp-warn', bad: 'lp-bad', mute: 'lp-mute',
    };
    const PHASE = {
      active: { label: '已连接', tone: 'ok' },
      disposed: { label: '已停用', tone: 'warn' },
      failed: { label: '连接失败', tone: 'bad' },
      pending: { label: '连接中', tone: 'warn' },
      loading: { label: '连接中', tone: 'warn' },
      unloading: { label: '卸载中', tone: 'warn' },
    };
    const VERDICT = {
      ghost: { label: '幽灵', tone: 'bad' },
      unlisted: { label: '未登记', tone: 'warn' },
      'host-builtin': { label: '宿主内置', tone: 'mute' },
      'not-mounted': { label: '未挂载', tone: 'warn' },
      ok: { label: '正常', tone: 'ok' },
    };

    function stateTone(state) {
      if (state === 'Committed') return 'ok';
      if (state === 'RestartRequired') return 'warn';
      if (state === 'Refused') return 'warn';
      if (state === 'Failed') return 'bad';
      return '';
    }

    function describe(res) {
      if (!res || typeof res !== 'object') return { text: '没有返回', tone: 'bad' };
      if (res.ok === false && res.code && !res.state) return { text: (res.code || '') + ' · ' + (res.message || '请求失败'), tone: 'bad' };
      const bits = [];
      bits.push(res.state || (res.ok ? 'Committed' : 'Failed'));
      if (res.code) bits.push(res.code);
      if (res.elapsedMs != null) bits.push(res.elapsedMs + ' ms');
      if (res.message) bits.push(res.message);
      if (res.restartReason) bits.push('需重启：' + res.restartReason);
      const ch = res.changed && typeof res.changed === 'object' ? Object.keys(res.changed) : [];
      if (ch.length) bits.push('变更：' + ch.join('、'));
      return { text: bits.join(' · '), tone: stateTone(res.state) || (res.ok ? 'ok' : 'bad') };
    }

    // ---------- 小组件 ----------
    const Dot = ({ tone }) => h('span', { className: 'lp-dot ' + (tones(tone)) });
    function tones(t) { return TONES[t] || ''; }

    const Badge = ({ tone, children }) =>
      h('span', { className: 'lp-badge ' + tones(tone) }, h('span', { className: 'lp-dot' }), children);

    const Btn = ({ tone, primary, small, disabled, onClick, children }) =>
      h('button', {
        type: 'button',
        className: 'lp-btn' + (primary ? ' primary' : '') + (tone === 'bad' ? ' danger' : '') + (small ? ' sm' : ''),
        disabled: Boolean(disabled),
        onClick,
      }, children);

    const Field = ({ label, children }) =>
      h('label', { className: 'lp-field' }, label, children);

    /**
     * 粘贴的 JSON 解析成 /mcp/save 的 payload：支持 {mcpServers:{…}}、{servers:{…}} 与顶层 {名称:{…}}。
     * 每台需要 url（http）或 command（stdio）；args 收成数组。
     */
    function parseMcpJson(text) {
      const raw = String(text || '').trim();
      if (!raw) throw new Error('先粘贴 JSON');
      let doc;
      try { doc = JSON.parse(raw); } catch (e) { throw new Error('JSON 语法错：' + String((e && e.message) || e)); }
      if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('顶层必须是对象');
      const servers = doc.mcpServers && typeof doc.mcpServers === 'object' ? doc.mcpServers
        : doc.servers && typeof doc.servers === 'object' ? doc.servers
          : doc;
      const out = [];
      Object.keys(servers).forEach((name) => {
        const cfg = servers[name];
        if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return;
        const url = typeof cfg.url === 'string' ? cfg.url : (typeof cfg.serverUrl === 'string' ? cfg.serverUrl : '');
        if (url) { out.push({ serverName: name, transport: 'http', url }); return; }
        if (typeof cfg.command === 'string' && cfg.command.trim()) {
          out.push({
            serverName: name, transport: 'stdio', command: cfg.command.trim(),
            args: Array.isArray(cfg.args) ? cfg.args.map((a) => String(a)) : [],
          });
        }
      });
      if (!out.length) throw new Error('没解析到服务器（每台需要 command 或 url）');
      return out;
    }

    // ---------- 服务器视图 ----------
    function ServerView(props) {
      const { rows, q, setQ, filter, setFilter, busy, onOp, form, setForm, openForm, setOpenForm, submitForm, resetForm } = props;
      const [jsonText, setJsonText] = React.useState('');
      const [jsonMsg, setJsonMsg] = React.useState('');

      const list = (rows || []).filter((r) => {
        if (filter === 'connected' && r.phase !== 'active') return false;
        if (filter === 'stopped' && r.phase !== 'disposed') return false;
        if (filter === 'missing' && r.mounted) return false;
        if (filter === 'managed' && !r.managed) return false;
        const s = q.trim().toLowerCase();
        if (!s) return true;
        return [r.serverName, r.transport, r.command, r.url].some((v) => String(v || '').toLowerCase().includes(s));
      });

      const parseInto = (addAll) => {
        let list;
        try {
          list = parseMcpJson(jsonText);
        } catch (err) {
          setJsonMsg('解析失败：' + String((err && err.message) || err));
          return;
        }
        if (!addAll) {
          const first = list[0];
          setForm({
            serverName: first.serverName,
            transport: first.transport,
            command: first.command || '',
            args: (first.args || []).join(' '),
            url: first.url || '',
          });
          setJsonMsg('已填入 ' + first.serverName + (list.length > 1 ? '（共解析到 ' + list.length + ' 台，可点「解析并全部添加」）' : ''));
          return;
        }
        setJsonMsg('正在添加 ' + list.length + ' 台…');
        onOp('JSON 添加 ' + list.length + ' 台', () => {
          const bad = [];
          let chain = Promise.resolve();
          list.forEach((item) => {
            chain = chain.then(() => call('/mcp/save', item).then((r) => {
              const ok = r && (r.state === 'Committed' || r.state === 'RestartRequired');
              if (!ok) bad.push(item.serverName + (r && r.message ? '（' + r.message + '）' : ''));
            }).catch(() => bad.push(item.serverName)));