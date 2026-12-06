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
          });
          return chain.then(() => ({
            text: 'JSON 添加 ' + (list.length - bad.length) + '/' + list.length + (bad.length ? '，失败 ' + bad.join('、') : ''),
            tone: bad.length ? 'bad' : 'ok',
          }));
        });
      };

      const edit = (row) => {
        setForm({
          serverName: row.serverName,
          transport: row.transport === 'http' || row.transport === 'streamable-http' ? 'http' : 'stdio',
          command: row.command || '',
          args: '',
          url: row.url || '',
        });
        setOpenForm(true);
      };

      return h('div', null,
        h('div', { className: 'lp-bar' },
          h('input', { className: 'lp-input lp-search', placeholder: '搜索名称 / 命令 / URL', value: q, onChange: (e) => setQ(e.target.value) }),
          h('select', { className: 'lp-input', value: filter, onChange: (e) => setFilter(e.target.value) },
            h('option', { value: 'all' }, '全部'),
            h('option', { value: 'connected' }, '已连接'),
            h('option', { value: 'stopped' }, '已停用'),
            h('option', { value: 'missing' }, '未挂载'),
            h('option', { value: 'managed' }, '可管理')),
          h(Btn, {
            onClick: () => {
              try {
                const payload = {
                  exportedAt: new Date().toISOString(),
                  servers: (rows || []).map((r) => ({
                    serverName: r.serverName, transport: r.transport, command: r.command,
                    url: r.url, managed: r.managed, mounted: r.mounted, phase: r.phase, toolCount: r.toolCount,
                  })),
                };
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                const href = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = href;
                a.download = 'mcp-servers-' + new Date().toISOString().slice(0, 10) + '.json';
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => { try { URL.revokeObjectURL(href); } catch (_) {} }, 1000);
              } catch (_) {}
            },
          }, '导出 JSON'),
          h(Btn, { primary: true, onClick: () => { resetForm(); setOpenForm(true); } }, '新增服务器')),

        h('div', { className: 'lp-scroll' },
          h('table', { className: 'lp-table' },
            h('thead', null, h('tr', null,
              ['服务器', '传输', '命令 / URL', '状态', '工具', '操作'].map((t) => h('th', { key: t }, t)))),
            h('tbody', null,
              list.length === 0
                ? h('tr', null, h('td', { colSpan: 6 }, h('div', { className: 'lp-empty' }, rows && rows.length ? '没有匹配的服务器' : '还没有配置 MCP 服务器，点「新增服务器」加一台。')))
                : list.map((r) => {
                    const ph = PHASE[r.phase] || null;
                    const tone = !r.mounted ? 'mute' : ph ? ph.tone : 'mute';
                    const label = !r.mounted ? '未挂载' : ph ? ph.label : String(r.phase || '未知');
                    return h('tr', { key: r.serverName },
                      h('td', null,
                        h('div', { style: { fontWeight: 600 } }, r.serverName),
                        r.managed ? null : h('div', { className: 'lp-sub' }, '只读（不在补丁层）')),
                      h('td', null, h('span', { className: 'lp-mono' }, r.transport || '-')),
                      h('td', null, h('span', { className: 'lp-mono' }, (r.transport === 'http' || r.transport === 'streamable-http' ? r.url : r.command) || '-')),
                      h('td', null, h('span', { className: tones(tone), style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } }, h('span', { className: 'lp-dot' }), label)),
                      h('td', null, String(r.toolCount == null ? '-' : r.toolCount)),
                      h('td', { style: { textAlign: 'right', whiteSpace: 'nowrap' } },
                        h(Btn, { small: true, disabled: busy, onClick: () => onOp('重连 ' + r.serverName, () => call('/mcp/restart', { serverName: r.serverName })) }, '重连'),
                        ' ',
                        r.managed
                          ? (r.phase === 'disposed'
                              ? h(Btn, { small: true, disabled: busy, onClick: () => onOp('启用 ' + r.serverName, () => call('/mcp/enable', { serverName: r.serverName })) }, '启用')
                              : h(Btn, { small: true, disabled: busy, onClick: () => onOp('停用 ' + r.serverName, () => call('/mcp/disable', { serverName: r.serverName })) }, '停用'))
                          : null,
                        r.managed ? ' ' : null,
                        r.managed ? h(Btn, { small: true, disabled: busy, onClick: () => edit(r) }, '编辑') : null,
                        r.managed ? ' ' : null,
                        r.managed
                          ? h(Btn, {
                              small: true, tone: 'bad', disabled: busy,
                              onClick: () => {
                                if (!window.confirm('删除 ' + r.serverName + '？会清掉它的补丁层覆盖行（有备份），随即对账生效。')) return;
                                onOp('删除 ' + r.serverName, () => call('/mcp/delete', { serverName: r.serverName }));
                              },
                            }, '删除')
                          : null));
                  }))),
        ),

        openForm ? h('form', {
          className: 'lp-form',
          onSubmit: (e) => { e.preventDefault(); submitForm(); },
        },
          h('h3', null, form.serverName ? '编辑 / 覆盖 ' + form.serverName : '新增服务器'),
          h('div', { className: 'full' },
            h(Field, { label: '粘贴 JSON 自动填入（支持 {"mcpServers":{…}}、{"servers":{…}} 或顶层 {名称:{…}}）' },
              h('textarea', {
                className: 'lp-input',
                rows: 4,
                style: { minHeight: '70px', fontFamily: 'ui-monospace,Consolas,monospace', fontSize: '11.5px' },
                value: jsonText,
                onChange: (e) => setJsonText(e.target.value),
                placeholder: '{"mcpServers":{"my-server":{"command":"C:\\Python312\\python.exe","args":["D:\\run_server.py"]}}}',
              })),
            h('div', { className: 'lp-bar', style: { margin: '6px 0 0' } },
              h(Btn, { small: true, onClick: () => parseInto(false) }, '解析填入'),
              h(Btn, { small: true, onClick: () => parseInto(true) }, '解析并全部添加'),
              jsonMsg ? h('span', { className: 'lp-sub' }, jsonMsg) : null)),
          h(Field, { label: '名称（serverName）' },
            h('input', { className: 'lp-input', value: form.serverName, onChange: (e) => setForm({ ...form, serverName: e.target.value }), placeholder: 'my-server' })),
          h(Field, { label: '传输' },
            h('select', { className: 'lp-input', value: form.transport, onChange: (e) => setForm({ ...form, transport: e.target.value }) },
              h('option', { value: 'stdio' }, 'stdio（本地命令）'),
              h('option', { value: 'http' }, 'http（URL）'))),
          form.transport === 'http'
            ? h(Field, { label: 'URL', },
                h('input', { className: 'lp-input full', value: form.url, onChange: (e) => setForm({ ...form, url: e.target.value }), placeholder: 'https://example.com/mcp' }))
            : h(Field, { label: '命令（stdio）' },
                h('input', { className: 'lp-input', value: form.command, onChange: (e) => setForm({ ...form, command: e.target.value }), placeholder: 'C:\\Python312\\python.exe' })),
          form.transport === 'http'
            ? null
            : h(Field, { label: '参数（空格分隔）' },
                h('input', { className: 'lp-input', value: form.args, onChange: (e) => setForm({ ...form, args: e.target.value }), placeholder: 'D:\\path\\run_server.py' })),
          h('div', { className: 'full lp-bar', style: { margin: 0 } },
            h(Btn, { primary: true, disabled: busy }, form.serverName ? '保存并热生效' : '新增并热生效'),
            h(Btn, { onClick: () => { resetForm(); setOpenForm(false); } }, '取消')),
        ) : null,
      );
    }

    // ---------- 插件视图 ----------
    function GhostView(props) {
      const { ghosts, load, busy, onOp } = props;
      const [showBuiltin, setShowBuiltin] = React.useState(false);
      const [q, setQ] = React.useState('');
      const c = (ghosts && ghosts.counts) || {};
      const cards = [
        ['正常', c.ok, 'ok'],
        ['幽灵', c.ghost, c.ghost ? 'bad' : 'ok'],
        ['未登记', c.unlisted, c.unlisted ? 'warn' : 'ok'],
        ['宿主内置', c.hostBuiltin, 'mute'],
        ['清单未挂载', c.notMounted, c.notMounted ? 'warn' : 'mute'],
      ];
      const mounted = [].concat(
        (ghosts && ghosts.ghosts) || [],
        (ghosts && ghosts.unlisted) || [],
        (ghosts && ghosts.hostBuiltin) || [],
        (ghosts && ghosts.ok) || [],
      );
      const missing = ((ghosts && ghosts.notMounted) || []).map((name) => ({ package: name, verdict: 'not-mounted', mounted: false }));
      const all = mounted.concat(missing)
        .filter((r) => showBuiltin || r.verdict !== 'host-builtin')
        .filter((r) => {
          const s = q.trim().toLowerCase();
          return s === '' || String(r.package || '').toLowerCase().includes(s);
        })
        .sort((a, b) => String(a.package).localeCompare(String(b.package)));

      const reloadOne = (r) => onOp('重载 ' + r.package, () => call('/profile/reload', { package: r.package }))
        .then(() => load())
        .catch(() => {});

      return h('div', null,
        h('div', { className: 'lp-bar' },
          h(Btn, { primary: true, onClick: load }, '重新体检'),
          h('input', { className: 'lp-input lp-search', placeholder: '按包名过滤', value: q, onChange: (e) => setQ(e.target.value) }),
          h('label', { className: 'lp-sub', style: { display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' } },
            h('input', { type: 'checkbox', checked: showBuiltin, onChange: (e) => setShowBuiltin(e.target.checked) }),
            '显示宿主内置（' + (c.hostBuiltin == null ? '-' : c.hostBuiltin) + '）')),
        h('div', { className: 'lp-cards' },
          cards.map(([k, v, tone]) => h('div', { key: k, className: 'lp-card' },
            h('div', { className: 'lp-k' }, k),
            h('div', { className: 'lp-v ' + tones(tone) }, v == null ? '-' : String(v))))),
        ghosts && ghosts.ok === false
          ? h('div', { className: 'lp-note-box' }, '体检没跑成：' + (ghosts.message || ghosts.code || '未知原因'))
          : null,
        ghosts && ghosts.advised ? h('div', { className: 'lp-note-box', style: { borderLeftColor: 'var(--lp-ok)' } }, ghosts.advised) : null,
        h('div', { className: 'lp-list', style: { marginTop: '12px' } },
          all.length
            ? all.map((r) => h('div', { className: 'lp-item', key: r.package },
                h('span', { className: 'lp-mono', style: { opacity: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, r.package),
                h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 } },
                  h('span', { className: 'lp-sub', style: { whiteSpace: 'nowrap' } },
                    r.verdict === 'not-mounted'
                      ? '清单有、进程没挂载'
                      : '条目 ' + r.entries + ' · 活跃 ' + r.active + ' · 清单 ' + (r.inManifest ? '有' : '无') + ' · 磁盘 ' + (r.onDisk ? '有' : '无')),
                  h('span', { className: tones((VERDICT[r.verdict] || {}).tone), style: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', whiteSpace: 'nowrap' } },
                    h('span', { className: 'lp-dot' }), (VERDICT[r.verdict] || {}).label || r.verdict),
                  h(Btn, { small: true, disabled: busy, onClick: () => reloadOne(r) }, '重载'))))
            : h('div', { className: 'lp-sub' }, '没有匹配的插件')),
        h('div', { className: 'lp-sub', style: { marginTop: '16px' } },
          '按包名排序。每行的「重载」只重启这一个包（loader 条目 refresh），其余插件不受影响；未挂载的包点重载会走一次全量对账把它挂上。体检本身只读。'),
      );
    }

    // ---------- 说明视图（2026-12-02 按博士要求下线：不再挂页签，代码保留便于恢复） ----------
    function AboutView(props) {
      const { status } = props;
      return h('div', { className: 'lp-about' },
        h('p', null, h('b', null, '这个面板做什么')), 
        h('p', null, '把「改完的文件直接生效」和「MCP 服务器的增删改与重连」收在一处。所有操作都立刻对账（reconcileProfile），不重启 DSH；真正需要重启的少数情况会明确回 RestartRequired，而不是假装成功。'),
        h('p', null, h('b', null, '服务器页'), null),
        h('p', null, '表格列出全部 MCP 服务器：标「只读」的不在补丁层（改不了它的配置），其余均可重连、启用、停用、编辑、删除。新增或覆盖一台服务器后立即热生效。'),
        h('p', null, h('b', null, '插件体检页'), null),
        h('p', null, '只读对照「进程里跑着的包」与「profile 清单」：幽灵＝文件已删仍在跑（重启才清）；未登记＝磁盘有、清单无；宿主内置＝@deepseek-ai/* 正常；清单未挂载＝清单有、进程没挂。'),
        h('p', null, h('b', null, '安全边界'), null),
        h('p', null, '只接受本机请求；写接口只有一个总开关（config.enabled / DSH_HOTSWAP=off / 落盘 off 文件，任一生效即全关）。每次写操作都留证据，带 opId。'),
        status && status.dataDir ? h('p', { className: 'lp-sub' }, '证据目录：' + status.dataDir) : null,
        status && status.api ? h('p', { className: 'lp-sub' }, '接口前缀：' + status.api) : null,
        h('p', null, h('b', null, '热加载与 UI 刷新的边界')),
        h('p', null, '热加载（对账）只把宿主进程里的插件与 MCP 配置对齐，不会重载浏览器里已加载的 client.js；改样式、文案、组件必须「UI 刷新」整页重载。'),
        h('p', null, '整页刷新用浏览器自带刷新（菜单或 Ctrl+R），或点本面板的「UI 刷新页面」按钮：DSH 没有注册刷新命令，也没有可配置的刷新快捷键，所以插件只留按钮、不做按键。'),
        h('p', null, '所以改完 client.js：热加载对账照常做（它只管宿主插件与 MCP），再手动刷新一次页面就能看到新样式。'),
      );
    }

    // ---------- 主面板 ----------
    function Panel() {
      const [status, setStatus] = React.useState(null);
      const [rows, setRows] = React.useState(null);
      const [ghosts, setGhosts] = React.useState(null);
      const [tab, setTab] = React.useState('ghosts');
      const [note, setNote] = React.useState({ text: '', tone: '' });
      const [busy, setBusy] = React.useState(false);
      const [q, setQ] = React.useState('');
      const [filter, setFilter] = React.useState('all');
      const [openForm, setOpenForm] = React.useState(false);
      const [form, setForm] = React.useState({ serverName: '', transport: 'stdio', command: '', args: '', url: '' });
      const [hash, setHash] = React.useState(null);
      const [newHash, setNewHash] = React.useState(null);
      const [appliedAt, setAppliedAt] = React.useState('');
      React.useEffect(() => {
        const onKey = (e) => {
          if (capRef.current) return;
          if (!matchesKey(e, keySpec(keyRef.current))) return;
          e.preventDefault();
          try { window.location.reload(); } catch (_) {}
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
      }, []);
      const baseRef = React.useRef(null);

      const loadAll = React.useCallback(() => {
        return Promise.all([
          call('/status').catch(() => null),
          call('/mcp/inventory').catch(() => null),
          call('/profile/ghosts').catch(() => null),
        ]).then(([st, inv, gh]) => {
          if (st) setStatus(st);
          if (inv && Array.isArray(inv.inventory)) setRows(inv.inventory);
          if (gh) setGhosts(gh);
        });
      }, []);

      React.useEffect(() => { loadAll(); }, [loadAll]);

      // 客户端包指纹：每 5 秒比对一次；变了说明插件换了包，刷新页面即可用上新面板。
      React.useEffect(() => {
        let stop = false;
        const tick = () => {
          call('/version').then((r) => {
            if (stop || !r || !r.ok || !r.clientHash) return;
            if (baseRef.current === null) { baseRef.current = r.clientHash; setHash(r.clientHash); return; }
            if (r.clientHash !== baseRef.current) setNewHash(r.clientHash);
          }).catch(() => {});
        };
        tick();
        const timer = setInterval(tick, 5000);
        return () => { stop = true; clearInterval(timer); };
      }, []);

      const onOp = (label, fn) => {
        if (busy) return Promise.resolve();
        setBusy(true);
        setNote({ text: label + '…', tone: '' });
        return fn()
          .then((r) => setNote(describe(r)))
          .catch((e) => setNote({ text: '请求失败：' + String((e && e.message) || e), tone: 'bad' }))
          .then(() => loadAll())
          .then(() => setBusy(false));
      };

      const restartAllMcp = () => call('/mcp/inventory').then((inv) => {
        const list = ((inv && inv.inventory) || []).filter((r) => r.mounted && r.phase === 'active');
        if (!list.length) return { text: '没有可重启的 MCP', tone: 'mute' };
        let done = 0;
        const bad = [];
        return list.reduce((chain, r) => chain.then(() => call('/mcp/restart', { serverName: r.serverName })
          .then((res) => { if (res && res.ok) done += 1; else bad.push(r.serverName); })
          .catch(() => bad.push(r.serverName))), Promise.resolve())
          .then(() => ({ text: 'MCP ' + done + '/' + list.length + (bad.length ? '，失败 ' + bad.join('、') : ''), tone: bad.length ? 'bad' : 'ok' }));
      });

      const checkUiVersion = () => call('/version').then((r) => {
        if (!r || !r.ok) return { text: '读不到版本', tone: 'mute' };
        if (baseRef.current && r.clientHash !== baseRef.current) {
          setNewHash(r.clientHash);
          return { text: 'UI 有新版本，刷新页面后生效', tone: 'warn' };
        }
        return { text: 'UI 已是最新 ' + r.clientHash, tone: 'ok' };
      }).catch(() => ({ text: '版本检查失败', tone: 'bad' }));

      // steps 串行执行（宿主写锁是全局的，不能并发）；每步结果汇总到 note。
      const runSteps = (label, steps) => {
        if (busy) return Promise.resolve();
        setBusy(true);
        const out = [];
        setNote({ text: label + '…', tone: '' });
        let chain = Promise.resolve();
        steps.forEach((st) => {
          chain = chain.then(() => st.run().then((r) => {
            const d = (r && typeof r === 'object' && r.text) ? r : describe(r);
            out.push(st.name + '：' + d.text);
            setNote({ text: out.join('  ·  '), tone: d.tone });
          }).catch((e) => {
            out.push(st.name + '：失败 ' + String((e && e.message) || e));
            setNote({ text: out.join('  ·  '), tone: 'bad' });
          }));
        });
        return chain.then(() => loadAll()).then(() => {
          setAppliedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
          setBusy(false);
        });
      };

      const submitForm = () => {
        const name = String(form.serverName || '').trim();
        if (!name) { setNote({ text: '先填 serverName', tone: 'bad' }); return; }
        const p = { serverName: name };
        if (form.transport === 'http') p.url = String(form.url || '').trim();
        else {
          p.command = String(form.command || '').trim();
          const a = String(form.args || '').trim();
          if (a) p.args = a.split(/\s+/);
        }
        onOp((rows || []).some((r) => r.serverName === name) ? '覆盖 ' + name : '新增 ' + name,
          () => call('/mcp/save', p)).then(() => setOpenForm(false));
      };

      const resetForm = () => setForm({ serverName: '', transport: 'stdio', command: '', args: '', url: '' });

      const enabled = status ? status.enabled : null;

      return h('div', { className: 'lp-root' },
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),

        h('div', { className: 'lp-runbar' },
          h('div', { className: 'lp-bar', style: { margin: 0 } },
            h('button', {
              type: 'button',
              className: 'lp-btn primary',
              disabled: busy || enabled === false,
              onClick: () => runSteps('一键重载', [
                { name: '插件对账', run: () => call('/profile/apply', {}) },
                { name: 'MCP 重启', run: restartAllMcp },
                { name: 'UI 检查', run: checkUiVersion },
              ]),
              style: { fontSize: '13.5px', padding: '10px 22px', borderRadius: '9px', fontWeight: 650 },
            }, busy ? '执行中…' : '一键重载'),
            h('span', { className: 'lp-sub', style: { fontSize: '12px' } }, 'v' + ((status && status.version) || '1.0.0'))),
          h('div', { className: 'lp-bar', style: { margin: 0 } },
            h(Btn, { disabled: busy || enabled === false, onClick: () => runSteps('插件重载', [{ name: '插件重载', run: () => call('/profile/apply', {}) }]) }, '插件重载（全部）'),
            h(Btn, { disabled: busy || enabled === false, onClick: () => runSteps('MCP重启', [{ name: 'MCP 重启', run: restartAllMcp }]) }, 'MCP重启（全部）'),
            h(Btn, { primary: Boolean(newHash), disabled: busy, onClick: () => { try { window.location.reload(); } catch (e) {} } }, 'UI重载'),
            enabled === false ? h('span', { className: 'lp-sub' }, '总开关关闭时写操作一律 Refused') : null),
        ),

        h('div', { className: 'lp-tabs' },
          h('button', { className: 'lp-tab' + (tab === 'ghosts' ? ' on' : ''), onClick: () => setTab('ghosts') }, '插件'),
          h('button', { className: 'lp-tab' + (tab === 'servers' ? ' on' : ''), onClick: () => setTab('servers') }, 'MCP')),

        tab === 'servers'
          ? h(ServerView, {
              rows, q, setQ, filter, setFilter, busy, onOp,
              form, setForm, openForm, setOpenForm, submitForm, resetForm,
            })
          : null,
        tab === 'ghosts' ? h(GhostView, { ghosts, busy, onOp, load: () => onOp('体检', () => call('/profile/ghosts')) }) : null,

        h('div', { className: 'lp-note ' + tones(note.tone) }, note.text),
        appliedAt ? h('div', { className: 'lp-sub' }, '上次操作：' + appliedAt) : null,
      );
    }

    // ---------- 本轮热加载痕迹（回复下方小字，全局单例轮询） ----------
    const LP_TAIL = { items: [], subs: new Set(), timer: null, sessionId: '', seq: 0, latestId: 0, lastSubs: new Set(), lastMountAt: 0 };
    /** 真正挂载完成的尾部节点：判定“最后一条”时只看它们，跳过宿主刚插入的占位。 */
    const LP_TAIL_MOUNTED = new Set();

    function lpTailPoll() {
      if (!LP_TAIL.subs.size) return;
      const sid = LP_TAIL.sessionId;
      const q = sid ? ('?session=' + encodeURIComponent(sid)) : '';
      call('/activity' + q).then((r) => {
        if (!r || !r.ok) return;
        const next = Array.isArray(r.items) ? r.items.slice(-3) : [];
        if (JSON.stringify(next) === JSON.stringify(LP_TAIL.items)) return;
        LP_TAIL.items = next;
        LP_TAIL.subs.forEach((fn) => { try { fn(next); } catch (_) {} });
      }).catch(() => {});
      // 模型调用过 lp_ui_reload：本回合结束后整页刷新一次，同一标记只刷一次
      call('/ui/pending').then((r) => {
        if (!r || !r.pending) return;
        const at = String(r.at || '');
        try {
          if (window.sessionStorage.getItem('lp-ui-reload') === at) return;
          window.sessionStorage.setItem('lp-ui-reload', at);
        } catch (_) {}
        call('/ui/clear', {}).catch(() => {});
        try { window.location.reload(); } catch (_) {}
      }).catch(() => {});
    }

    // 不依赖 turnTail 组件：全局定时把「最后一个尾部节点的尺寸与兄弟节点」上报给宿主，用于排查空白
    function lpDiagReport() {
      try {
        const nodes = Array.from(document.querySelectorAll('[data-livepatch-tail]'));
        const shown = nodes.filter((node) => node.getBoundingClientRect().height > 0);
        const el = shown[shown.length - 1] || nodes[nodes.length - 1];
        const rectOf = (node) => {
          if (!node) return null;
          const r = node.getBoundingClientRect();
          return { y: Math.round(r.y), h: Math.round(r.height) };
        };
        const costNote = document.querySelector('.cm-note');
        const writeback = document.querySelector('.dsh-knowledge-writeback-notice');
        if (!el) {
          call('/ui/dom-report', { at: Date.now(), count: 0, cost: rectOf(costNote), writeback: rectOf(writeback) }).catch(() => {});
          return;
        }
        const parent = el.parentElement;
        const chain = [];
        let node = parent;
        for (let i = 0; i < 3 && node; i += 1) {
          const r = node.getBoundingClientRect();
          chain.push({ tag: node.tagName, cls: String(node.className || '').slice(0, 60), style: String(node.getAttribute('style') || '').slice(0, 40), h: Math.round(r.height), w: Math.round(r.width) });
          node = node.parentElement;
        }
        const children = parent
          ? Array.from(parent.children).map((c) => ({
              tag: c.tagName,
              cls: String(c.className || '').slice(0, 60),
              mine: c.getAttribute('data-livepatch-tail') || '',
              style: String(c.getAttribute('style') || '').slice(0, 40),
              h: Math.round(c.getBoundingClientRect().height),
              text: String(c.textContent || '').slice(0, 28),
            }))
          : [];
        call('/ui/dom-report', { at: Date.now(), count: nodes.length, self: rectOf(el), cost: rectOf(costNote), writeback: rectOf(writeback), chain, children }).catch(() => {});
      } catch (_) {}
    }

    function lpTailEnsure() {
      if (LP_TAIL.timer) return;
      LP_TAIL.timer = setInterval(lpTailPoll, 2500);
      lpTailPoll();
    }

    function HotswapTail(props) {
      const sessionId = (props && (props.sessionId || (props.inject && props.inject.sessionId))) || '';
      const [items, setItems] = React.useState(LP_TAIL.items);
      const [isLast, setIsLast] = React.useState(false);
      const ref = React.useRef(null);
      const idRef = React.useRef(0);
      React.useEffect(() => {
        if (sessionId && LP_TAIL.sessionId !== sessionId) {
          LP_TAIL.sessionId = sessionId;
          LP_TAIL.items = [];
          setItems([]);
        }
        LP_TAIL.subs.add(setItems);
        lpTailEnsure();
        return () => { LP_TAIL.subs.delete(setItems); };
      }, [sessionId]);
      // 一次性上报自身与父容器的尺寸，用来排查「中间空白」
      React.useEffect(() => {
        if (!isLast) return undefined;
        const timer = setTimeout(() => {
          try {
            const el = ref.current;
            if (!el) return;
            const parent = el.parentElement;
            const rectOf = (node) => {
              const r = node.getBoundingClientRect();
              return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
            };
            const info = {
              at: Date.now(),
              self: rectOf(el),
              selfStyle: el.getAttribute('style'),
              parent: parent ? { cls: String(parent.className || '').slice(0, 80), style: parent.getAttribute('style'), rect: rectOf(parent) } : null,
              siblings: parent
                ? Array.from(parent.children).map((c) => ({ tag: c.tagName, cls: String(c.className || '').slice(0, 60), name: String(c.getAttribute('data-livepatch-tail') || ''), h: Math.round(c.getBoundingClientRect().height) }))
                : [],
            };
            call('/ui/diag', info).catch(() => {});
          } catch (_) {}
        }, 2500);
        return () => clearTimeout(timer);
      }, [isLast]);
      // 「最后一条回复」按 DOM 顺序判定（视觉顺序才是用户看到的顺序），每 1.5 秒重算
      React.useEffect(() => {
        if (ref.current) LP_TAIL_MOUNTED.add(ref.current);
        const check = () => {
          try {
            // 用文档顺序判定：最后一条消息的 turnTail 就是用户看到的那一条
            // （不能用 getBoundingClientRect 判高：未显示时高度为 0，会变成"不显示所以永远不显示"）
            const nodes = Array.from(document.querySelectorAll('[data-livepatch-tail]'));
            setIsLast(nodes.length > 0 && nodes[nodes.length - 1] === ref.current);
          } catch (_) {}
        };
        check();
        const timer = setInterval(check, 1500);
        return () => {
          clearInterval(timer);
          if (ref.current) LP_TAIL_MOUNTED.delete(ref.current);
        };
      }, []);
      // 只要窗口内有调用记录就显示：插件功能每被调用一次，就在最新回复下方出现一行
      const visible = items;
      const lines = visible.map((it) => {
        let time = '';
        try { time = new Date(it.at).toLocaleTimeString('zh-CN', { hour12: false }); } catch (_) {}
        return (it.summary || it.tool || '热加载') + (it.state ? ' · ' + it.state : '') + (time ? ' · ' + time : '');
      });
      const show = visible.length > 0 && isLast;
      return h('div', {
        ref,
        'data-livepatch-tail': '1',
        style: show
          ? { fontSize: '12px', opacity: 0.55, marginTop: '0', lineHeight: 1.7, userSelect: 'text' }
          : { display: 'none' },
      }, show ? ('热加载：' + lines.join('；')) : null);
    }

    function apply(ctx) {
      // 客户端插件抛错可能连累整个界面，任何异常都只记日志。
      const mount = (id, order, label, component) => {
        try {
          ctx.slots.inject('conversation.view', () => ctx.slots.register({
            name: 'conversation.view',
            id,
            order,
            label: () => label,
          }, component));
        } catch (e) {
          try { console.error('[dsh-livepatch] 挂载失败 ' + id, e); } catch (_) {}
        }
      };
      mount('dsh-livepatch', 40, '热加载', Panel);
      // 轮询与诊断由 apply 直接启动，不依赖 turnTail 组件是否已挂载
      try {
        lpTailEnsure();
        lpDiagReport();
        setInterval(lpDiagReport, 10000);
      } catch (e) {
        try { console.error('[dsh-livepatch] 全局轮询启动失败', e); } catch (_) {}
      }
      // 回复下方一行小字：本轮用了哪些热加载、成没成
      try {
        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: 'dsh-livepatch-tail',
          order: 34,
          inject: (sessionId) => ({ sessionId }),
        }, HotswapTail));
      } catch (e) {
        try { console.error('[dsh-livepatch] 尾部小字挂载失败', e); } catch (_) {}
      }
    }

    return { apply, inject: ['slots'] };
  },
});
