window.__ModuleLoader__.load({
  id: '@local/dsh-vpn-watchdog',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const PANEL_ID = 'vpn-watchdog';
    const NS = 'vpnWatchdog';
    const API = '/api/vpn-watchdog';

    /* ------------------------------------------------------------------ */
    /* 文案                                                                 */
    /* ------------------------------------------------------------------ */
    const zh = {
      panel: '看门狗',
      title: '代理看门狗',
      subtitle: '代理看门狗的操作台：启停看门狗、查流量、恢复网络、带代理运行、提交推送。纯本地操作，不经过模型。',
      running: '运行中',
      stopped: '已停止',
      relay: '中转端口',
      guardPid: '守护进程',
      busy: '正在执行',
      idle: '空闲',
      never: '还没执行过',
      lastOk: '上次成功',
      lastFail: '上次失败',
      actions: '操作',
      start: '启动看门狗',
      stop: '停止看门狗',
      traffic: '查流量',
      restore: '恢复网络',
      push: '提交推送',
      proxy: '带代理运行',
      pushMessage: '提交信息（留空自动生成）',
      proxyCommand: '要执行的命令（在这个页面里跑，带 127.0.0.1:17890 代理）',
      run: '运行',
      output: '输出（最后 50 行）',
      dock: '停靠到右侧栏（可拖动改宽度）',
      guide: '代理看门狗：启停、查流量、恢复网络、带代理运行、提交推送',
      latency: '延迟 / 速度',
      latencyHint: '延迟（蓝）· 速度 KB/s（绿），近 2 小时',
      weekTitle: '每日用量明细',
      todayTraffic: '今日流量',
      totalTraffic: '累计流量',
      days: '天',
      latencyNow: '当前延迟',
      speedNow: '当前速度',
      throughput: '吞吐测量',
      latencyAvg: '平均延迟',
      samples: '个采样',
      connectivity: '连通',
      hourTitle: '按小时流量（今日）',
      latencyTitle: '延迟曲线（近 2 小时）',
      dailyTitle: '每日用量（近 14 天）',
      heatTitle: '流量热力（14 天 × 24 小时）',
      empty: '暂无输出',
      refresh: '刷新',
      updatedAt: '统计截至',
    };

    const en = {
      panel: 'Watchdog',
      title: 'Proxy Watchdog',
      subtitle: 'Control panel for the proxy watchdog: start/stop, traffic, restore the network, run with the proxy, commit and push. Purely local; no model traffic.',
      running: 'Running',
      stopped: 'Stopped',
      relay: 'Relay port',
      guardPid: 'Guard PID',
      busy: 'Running',
      idle: 'Idle',
      never: 'Not run yet',
      lastOk: 'Last ok',
      lastFail: 'Last failed',
      actions: 'Actions',
      start: 'Start watchdog',
      stop: 'Stop watchdog',
      traffic: 'Traffic',
      restore: 'Restore network',
      push: 'Commit & push',
      proxy: 'Run with proxy',
      pushMessage: 'Commit message (blank = auto)',
      proxyCommand: 'Command to run with the 127.0.0.1:17890 proxy',
      run: 'Run',
      output: 'Output (last 50 lines)',
      empty: 'No output yet',
      refresh: 'Refresh',
    };

    /* ------------------------------------------------------------------ */
    /* 样式                                                                 */
    /* ------------------------------------------------------------------ */
    const STYLE_ID = 'vpn-watchdog-style';
    const css = `
      .vw-panel { display: flex; flex-direction: column; gap: 10px; padding: 12px 12px 18px; max-width: 100%; width: 100%; margin: 0; height: 100%; overflow-y: auto; container-type: inline-size; box-sizing: border-box; }
      .vw-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .vw-head h1 { margin: 0; font-size: 16px; font-weight: 650; }
      .vw-head p { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsh-text-2, #7a8290); }
      .vw-card { border: 1px solid var(--dsh-border, rgba(128,128,128,.22)); border-radius: 9px; padding: 10px 10px; background: var(--dsh-bg-2, transparent); min-width: 0; }
      .vw-card h2 { margin: 0 0 8px; font-size: 11px; letter-spacing: .04em; text-transform: uppercase; color: var(--dsh-text-2, #7a8290); font-weight: 600; }
      .vw-status { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 12.5px; }
      .vw-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
      .vw-dot.on { background: #2fbf71; box-shadow: 0 0 0 3px rgba(47,191,113,.16); }
      .vw-dot.off { background: #9aa0a6; }
      .vw-dot.busy { background: #e6a23c; animation: vw-pulse 1s ease-in-out infinite; }
      @keyframes vw-pulse { 50% { opacity: .35; } }
      .vw-meta { display: flex; flex-wrap: wrap; gap: 4px 10px; margin-top: 8px; font-size: 11.5px; color: var(--dsh-text-2, #7a8290); }
      .vw-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); gap: 6px; }
      .vw-btn { appearance: none; border: 1px solid var(--dsh-border, rgba(128,128,128,.3)); background: var(--dsh-bg-1, transparent); color: inherit; border-radius: 7px; padding: 7px 9px; font-size: 12px; cursor: pointer; text-align: left; min-width: 0; }
      .vw-btn:hover:not(:disabled) { border-color: var(--dsh-accent, #4c8dff); }
      .vw-btn:disabled { opacity: .45; cursor: not-allowed; }
      .vw-btn.primary { border-color: var(--dsh-accent, #4c8dff); }
      .vw-row { display: flex; gap: 6px; min-width: 0; }
      .vw-input { flex: 1; min-width: 0; border: 1px solid var(--dsh-border, rgba(128,128,128,.3)); background: var(--dsh-bg-1, transparent); color: inherit; border-radius: 7px; padding: 6px 8px; font-size: 12px; font-family: inherit; }
      .vw-pre { margin: 0; max-height: 360px; overflow: auto; font-family: ui-monospace, Consolas, monospace; font-size: 11px; line-height: 1.45; white-space: pre-wrap; word-break: break-all; background: var(--dsh-bg-1, rgba(0,0,0,.06)); border-radius: 7px; padding: 8px; }
      .vw-err { color: #e05252; font-size: 12.5px; margin-top: 8px; }
      .vw-tag { font-size: 11px; border-radius: 999px; padding: 2px 8px; background: var(--dsh-bg-3, rgba(128,128,128,.14)); color: var(--dsh-text-2, #7a8290); }
      .vw-tag.ok { color: #2fbf71; }
      .vw-tag.fail { color: #e05252; }
.vw-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
      .vw-kpi { border: 1px solid var(--dsh-border, rgba(128,128,128,.22)); border-left: 3px solid #4c8dff; border-radius: 10px; padding: 10px 12px; background: var(--dsh-bg-2, transparent); min-width: 0; }
      .vw-kpiLabel { font-size: 11px; color: var(--dsh-text-2, #9aa0a6); }
      .vw-kpiValue { font-size: 20px; font-weight: 700; margin-top: 4px; letter-spacing: -.01em; }
      .vw-kpiSub { font-size: 10.5px; color: var(--dsh-text-2, #9aa0a6); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .vw-charts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      @media (max-width: 820px) { .vw-charts { grid-template-columns: 1fr; } }
      .vw-card { position: relative; }
      .vw-chartHead { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
      .vw-chartHead h2 { margin: 0; }
      .vw-sub { font-size: 10.5px; color: var(--dsh-text-2, #8b949e); }
      .vw-tip { position: absolute; pointer-events: none; background: #2b2f36; color: #fff; font-size: 11px; padding: 3px 8px; border-radius: 6px; transform: translate(-50%, -110%); white-space: nowrap; z-index: 9; box-shadow: 0 2px 8px rgba(0,0,0,.35); }
      .vw-heatWrap { position: relative; display: grid; grid-template-columns: 30px 1fr; grid-template-rows: auto auto; gap: 4px 6px; }
      .vw-weekdays { display: grid; grid-template-rows: repeat(7, 14px); gap: 2px; font-size: 10.5px; line-height: 14px; color: var(--dsh-text-2, #8b949e); }
      .vw-heatGrid { display: grid; grid-auto-flow: column; grid-template-rows: repeat(7, 14px); grid-auto-columns: 14px; gap: 2px; overflow-x: auto; padding-bottom: 2px; }
      .vw-heatCell { width: 14px; height: 14px; border-radius: 2px; cursor: default; }
      .vw-months { display: grid; gap: 0 2px; font-size: 9.5px; color: var(--dsh-text-2, #8b949e); }
      .vw-months span { overflow: hidden; white-space: nowrap; }
      .vw-legend { grid-column: 2; display: flex; align-items: center; gap: 4px; font-size: 10.5px; color: var(--dsh-text-2, #8b949e); }
      .vw-legendCell { width: 10px; height: 10px; border-radius: 2px; }
      .vw-trend { position: relative; }
      .vw-trendBars { display: flex; align-items: flex-end; gap: 3px; height: 170px; background-image: repeating-linear-gradient(to top, rgba(128,128,128,.16) 0 1px, transparent 1px 25%); background-size: 100% 100%; }
      .vw-trendBar { flex: 1; height: 100%; display: flex; align-items: flex-end; min-width: 0; }
      .vw-trendFill { display: block; width: 100%; background: rgba(76,141,255,.75); border-radius: 2px 2px 0 0; }
      .vw-trendAxis { display: flex; justify-content: space-between; font-size: 9.5px; color: var(--dsh-text-2, #8b949e); margin-top: 4px; }
      .vw-latency { position: relative; height: 190px; background-image: repeating-linear-gradient(to top, rgba(128,128,128,.16) 0 1px, transparent 1px 25%); }
      .vw-latency svg { width: 100%; height: 100%; display: block; }
      .vw-axisY { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; font-size: 9.5px; color: var(--dsh-text-2, #8b949e); pointer-events: none; }
      .vw-list { display: flex; flex-direction: column; gap: 3px; }
      .vw-listRow { display: flex; align-items: center; gap: 6px; font-size: 11px; }
      .vw-listDate { width: 34px; color: var(--dsh-text-2, #8b949e); }
      .vw-listBarWrap { flex: 1; height: 6px; background: rgba(128,128,128,.14); border-radius: 3px; overflow: hidden; }
      .vw-listBar { display: block; height: 100%; background: rgba(76,141,255,.6); }
      .vw-listValue { width: 62px; text-align: right; }
      .vw-headRight { display: flex; align-items: center; gap: 10px; font-size: 11px; color: var(--dsh-text-2, #8b949e); }
      .vw-refresh { padding: 5px 12px; font-size: 11.5px; }
      .vw-kpi { background: linear-gradient(180deg, rgba(255,255,255,.045), rgba(255,255,255,0)); border-radius: 12px; padding: 12px 14px; }
      .vw-kpiLabel { display: flex; align-items: center; font-size: 11.5px; color: var(--dsh-text-2, #9aa0a6); }
      .vw-kpiIcon { display: inline-flex; width: 26px; height: 26px; border-radius: 8px; align-items: center; justify-content: center; margin-right: 8px; flex: none; }
      .vw-kpiValue { font-size: 24px; font-weight: 700; margin-top: 10px; }
      .vw-card { border-radius: 12px; }
      .vw-chartHead { margin-bottom: 10px; }
      .vw-chartHead h2 { font-size: 13.5px; font-weight: 700; display: flex; align-items: center; }
      .vw-chartHead h2::before { content: ''; display: inline-block; width: 3px; height: 14px; border-radius: 2px; background: #4c8dff; margin-right: 8px; }
      .vw-legend { display: flex; align-items: center; gap: 4px; font-size: 10.5px; color: var(--dsh-text-2, #8b949e); }
      .vw-plot { position: relative; padding-left: 34px; }
      .vw-yaxis { position: absolute; left: 0; top: 0; bottom: 18px; display: flex; flex-direction: column; justify-content: space-between; font-size: 9.5px; color: var(--dsh-text-2, #8b949e); }
    `;

    function ensureStyles() {
      if (document.getElementById(STYLE_ID)) return;
      const element = document.createElement('style');
      element.id = STYLE_ID;
      element.textContent = css;
      document.head.appendChild(element);
    }

    /* ------------------------------------------------------------------ */
    /* API                                                                  */
    /* ------------------------------------------------------------------ */
    async function api(path, init) {
      const response = await fetch(`${API}${path}`, {
        headers: { 'content-type': 'application/json' },
        ...init,
      });
      const payload = await response.json().catch(() => ({ ok: false, error: `HTTP ${response.status}` }));
      return payload;
    }

    function timeOf(value) {
      if (typeof value !== 'number' || value <= 0) return '';
      return new Date(value).toLocaleTimeString('zh-CN', { hour12: false });
    }

    /* ------------------------------------------------------------------ */
    /* 图表小工具（纯 SVG，不引依赖）                                        */
    /* ------------------------------------------------------------------ */
function fmtBytes(bytes) {
      if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
      const units = ['B', 'KB', 'MB', 'GB', 'TB'];
      let value = bytes;
      let index = 0;
      while (value >= 1024 && index < units.length - 1) {
        value /= 1024;
        index += 1;
      }
      return `${value >= 100 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
    }

const HEAT_LEVELS = ['rgba(255,255,255,.05)', '#0e4429', '#006d32', '#26a641', '#39d353'];

    function HeatLegend() {
      return h('div', { className: 'vw-legend' },
        h('span', null, '较少'),
        HEAT_LEVELS.map((color) => h('span', { key: color, className: 'vw-legendCell', style: { background: color } })),
        h('span', null, '较多')
      );
    }

    function Icon({ kind, color }) {
      const paths = {
        traffic: 'M8 2.5v10M8 12.5l3.5-3.5M8 12.5L4.5 9',
        total: 'M3 6.5l5-2.5 5 2.5-5 2.5-5-2.5zM3 10l5 2.5 5-2.5',
        latency: 'M1.5 8h3l1.5-4 2 8 1.5-4h3',
        speed: 'M7 1.5L3 9h4l-1 5.5 4.5-6.5H7l0-6.5z',
        avg: 'M8 2.5a5.5 5.5 0 105.5 5.5A5.5 5.5 0 008 2.5zM8 5v3.2l2 1.2',
        link: 'M2.5 11.5a5.5 5.5 0 0111 0M8 10.5v3M5 13.5h6',
      };
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: color, strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: paths[kind] })
      );
    }

    function Kpi({ label, value, sub, color, icon }) {
      return h('div', { className: 'vw-kpi', style: { borderLeftColor: color } },
        h('div', { className: 'vw-kpiLabel' },
          icon ? h('span', { className: 'vw-kpiIcon', style: { background: `${color}22` } }, h(Icon, { kind: icon, color })) : null,
          h('span', null, label)
        ),
        h('div', { className: 'vw-kpiValue' }, value),
        sub ? h('div', { className: 'vw-kpiSub' }, sub) : null
      );
    }

        function Tip({ tip }) {
      if (!tip) return null;
      return h('div', { className: 'vw-tip', style: { left: `${tip.x}px`, top: `${tip.y}px` } }, tip.text);
    }

    function localDate(offsetDays = 0) {
      const value = new Date();
      value.setDate(value.getDate() + offsetDays);
      return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    }

    function Spark({ values, color, height = 34 }) {
      const usable = values.filter((value) => typeof value === 'number' && Number.isFinite(value));
      if (usable.length < 2) return h('div', { className: 'vw-chartEmpty' }, '—');
      const max = Math.max(...usable);
      const min = Math.min(...usable);
      const span = max - min || 1;
      const step = 100 / (values.length - 1);
      const points = values
        .map((value, index) => {
          if (typeof value !== 'number' || !Number.isFinite(value)) return null;
          const x = index * step;
          const y = height - 2 - ((value - min) / span) * (height - 4);
          return `${x.toFixed(2)},${y.toFixed(2)}`;
        })
        .filter(Boolean)
        .join(' ');
      return h('svg', { className: 'vw-spark', viewBox: `0 0 100 ${height}`, preserveAspectRatio: 'none' },
        h('polyline', { points, fill: 'none', stroke: color, strokeWidth: 1.4, vectorEffect: 'non-scaling-stroke' })
      );
    }

    /* GitHub 风格活跃热力图：7 行 = 周一到周日，列 = 周 */
    function Heat({ daily }) {
      const [tip, setTip] = React.useState(null);
      if (!Array.isArray(daily) || daily.length === 0) return h('div', { className: 'vw-chartEmpty' }, '—');
      const byDate = new Map(daily.map((item) => [item.date, item.bytes]));
      const max = Math.max(1, ...daily.map((item) => item.bytes));
      const parse = (date) => new Date(`${date}T00:00:00`);
      const first = parse(daily[0].date);
      const last = parse(daily[daily.length - 1].date);
      const start = new Date(first);
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      const weeks = [];
      let cursor = new Date(start);
      while (cursor <= last) {
        const week = [];
        for (let day = 0; day < 7; day += 1) {
          const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
          week.push(key);
          cursor.setDate(cursor.getDate() + 1);
        }
        weeks.push(week);
      }
      const months = [];
      let previousMonth = '';
      for (const week of weeks) {
        const month = week[0].slice(5, 7);
        months.push(month === previousMonth ? '' : `${Number(month)}月`);
        previousMonth = month;
      }
      const levels = HEAT_LEVELS;
      const cellColor = (bytes) => {
        if (bytes === 0) return 'rgba(128,128,128,.10)';
        const ratio = bytes / max;
        if (ratio < 0.15) return levels[1];
        if (ratio < 0.4) return levels[2];
        if (ratio < 0.75) return levels[3];
        return levels[4];
      };
      return h('div', { className: 'vw-heatWrap' },
        h('div', { className: 'vw-weekdays' },
          ['一', '二', '三', '四', '五', '六', '日'].map((day) => h('span', { key: day }, day))
        ),
        h('div', null,
          h('div', { className: 'vw-heatGrid', onMouseLeave: () => setTip(null) },
            weeks.map((week, column) => week.map((date, row) => {
              const bytes = byDate.get(date) ?? 0;
              return h('span', {
                key: `${date}-${column}-${row}`,
                className: 'vw-heatCell',
                style: { background: cellColor(bytes) },
                onMouseEnter: (event) => setTip({
                  x: event.currentTarget.offsetLeft + 8 + column * 0,
                  y: event.currentTarget.offsetTop,
                  text: `${date} · ${bytes === 0 ? '无流量' : fmtBytes(bytes)}`,
                }),
              });
            }))
          ),
          h('div', { className: 'vw-months', style: { gridTemplateColumns: `repeat(${weeks.length}, 1fr)` } },
            months.map((label, index) => h('span', { key: index }, label))
          )
        ),
        h(Tip, { tip })
      );
    }

    /* 按小时流量趋势（今日 0-23 点） */
    function TrendHourly({ hourly }) {
      const [tip, setTip] = React.useState(null);
      const today = localDate(0);
      const buckets = new Map();
      for (const item of Array.isArray(hourly) ? hourly : []) {
        if (!item.key.startsWith(today)) continue;
        buckets.set(Number(item.key.slice(11, 13)), item.bytes);
      }
      const hours = Array.from({ length: 24 }, (_, hour) => buckets.get(hour) ?? 0);
      const max = Math.max(1, ...hours);
      return h('div', { className: 'vw-trend' },
        h('div', { className: 'vw-plot' },
          h('div', { className: 'vw-yaxis' }, h('span', null, fmtBytes(max)), h('span', null, fmtBytes(max / 2)), h('span', null, '0')),
          h('div', { className: 'vw-trendBars', onMouseLeave: () => setTip(null) },
          hours.map((bytes, hour) => h('div', {
            key: hour,
            className: 'vw-trendBar',
            onMouseEnter: (event) => setTip({ x: event.currentTarget.offsetLeft + 6, y: event.currentTarget.offsetTop, text: `${hour}:00 · ${bytes === 0 ? '无流量' : fmtBytes(bytes)}` }),
          },
            h('span', { className: 'vw-trendFill', style: { height: `${Math.max(1, (bytes / max) * 100)}%` } })
          ))
        ),
        ),
        h('div', { className: 'vw-trendAxis' },
          [2, 5, 8, 11, 14, 17, 20, 23].map((hour) => h('span', { key: hour }, `${hour}:00`))
        ),
        h(Tip, { tip })
      );
    }

    /* 延迟曲线：鼠标移上去显示该点的时间/延迟/速度 */
    function Latency({ series, color = '#4c8dff', unit = 'ms' }) {
      const [tip, setTip] = React.useState(null);
      const points = (Array.isArray(series) ? series : []).filter((item) => Number.isFinite(item.lat));
      if (points.length < 2) return h('div', { className: 'vw-chartEmpty' }, '—');
      const max = Math.max(...points.map((item) => item.lat), 1);
      const min = Math.min(...points.map((item) => item.lat));
      const span = max - min || 1;
      const width = 100;
      const height = 120;
      const step = width / (points.length - 1);
      const path = points.map((item, index) => {
        const x = index * step;
        const y = height - 6 - ((item.lat - min) / span) * (height - 14);
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
      }).join(' ');
      const area = `${path} L${width},${height} L0,${height} Z`;

      function hover(event) {
        const rect = event.currentTarget.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
        const index = Math.round(ratio * (points.length - 1));
        const item = points[index];
        const at = new Date(item.t);
        const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}:${String(at.getSeconds()).padStart(2, '0')}`;
        setTip({
          x: ratio * rect.width,
          y: 10,
          text: `${time} · ${item.lat} ${unit}${item.kbps ? ` · ${item.kbps} KB/s` : ''}`,
        });
      }

      return h('div', { className: 'vw-latency', onMouseMove: hover, onMouseLeave: () => setTip(null) },
        h('svg', { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none' },
          h('path', { d: area, fill: 'rgba(76,141,255,.12)', stroke: 'none' }),
          h('path', { d: path, fill: 'none', stroke: color, strokeWidth: 1.4, vectorEffect: 'non-scaling-stroke' })
        ),
        h('div', { className: 'vw-axisY' },
          h('span', null, `${max} ${unit}`),
          h('span', null, `${min} ${unit}`)
        ),
        h(Tip, { tip })
      );
    }

    function DailyList({ daily }) {
      const items = Array.isArray(daily) ? [...daily].slice(-7).reverse() : [];
      if (items.length === 0) return h('div', { className: 'vw-chartEmpty' }, '—');
      const max = Math.max(1, ...items.map((item) => item.bytes));
      return h('div', { className: 'vw-list' },
        items.map((item) => h('div', { key: item.date, className: 'vw-listRow' },
          h('span', { className: 'vw-listDate' }, item.date.slice(5)),
          h('span', { className: 'vw-listBarWrap' },
            h('span', { className: 'vw-listBar', style: { width: `${Math.max(2, (item.bytes / max) * 100)}%` } })
          ),
          h('span', { className: 'vw-listValue' }, fmtBytes(item.bytes))
        ))
      );
    }

        function PanelIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6l7-3z' }),
        h('path', { d: 'M9.5 12.2l1.8 1.8 3.4-3.6' })
      );
    }

    /* ------------------------------------------------------------------ */
    /* 面板                                                                 */
    /* ------------------------------------------------------------------ */
    function VpnPanel({ t }) {
      const [status, setStatus] = React.useState(null);
      const [lines, setLines] = React.useState([]);
      const [log, setLog] = React.useState({ lines: [], file: '', at: null });
      const [command, setCommand] = React.useState('');
      const [message, setMessage] = React.useState('');
      const [error, setError] = React.useState('');
      const [metrics, setMetrics] = React.useState({ series: [], daily: [], hourly: [], quota: [] });
      const [updatedAt, setUpdatedAt] = React.useState(null);

      const refreshStatus = React.useCallback(async () => {
        const result = await api('/status');
        if (result.ok) setStatus(result.value);
      }, []);

      const refreshOutput = React.useCallback(async () => {
        const result = await api('/output');
        if (result.ok) setLines(result.value.lines);
      }, []);

      /* 看门狗自己的日志（它启动时的 START/INFO/EVT 行都在这里） */
      const refreshLog = React.useCallback(async () => {
        const result = await api('/log?count=50');
        if (result.ok) setLog(result.value);
      }, []);

      /* 图表数据：延迟/速度序列、每日用量、小时热力、余额历史 */
      const refreshMetrics = React.useCallback(async () => {
        const result = await api('/metrics');
        if (result.ok) {
          setMetrics(result.value);
          setUpdatedAt(Date.now());
        }
      }, []);

      /** 手动刷新：四个数据源一起拉一遍 */
      const refreshAll = React.useCallback(async () => {
        await Promise.all([refreshStatus(), refreshOutput(), refreshLog(), refreshMetrics()]);
      }, [refreshStatus, refreshOutput, refreshLog, refreshMetrics]);

      React.useEffect(() => {
        ensureStyles();
        refreshStatus();
        refreshOutput();
        refreshLog();
        refreshMetrics();
        const timer = setInterval(refreshStatus, 3000);
        const logTimer = setInterval(refreshLog, 2000);
        const metricTimer = setInterval(refreshMetrics, 20000);
        return () => {
          clearInterval(timer);
          clearInterval(logTimer);
          clearInterval(metricTimer);
        };
      }, [refreshStatus, refreshOutput, refreshLog, refreshMetrics]);

      const busy = status?.busy ?? null;
      React.useEffect(() => {
        if (busy === null) return undefined;
        const timer = setInterval(refreshOutput, 800);
        return () => clearInterval(timer);
      }, [busy, refreshOutput]);

      async function act(action) {
        setError('');
        const result = await api('/action', { method: 'POST', body: JSON.stringify({ action }) });
        if (!result.ok) {
          setError(result.error || '操作失败');
          return;
        }
        setTimeout(refreshStatus, 400);
        setTimeout(refreshOutput, 700);
      }

      async function submit(path, payload) {
        setError('');
        const result = await api(path, { method: 'POST', body: JSON.stringify(payload) });
        if (!result.ok) {
          setError(result.error || '操作失败');
          return;
        }
        setTimeout(refreshStatus, 400);
        setTimeout(refreshOutput, 700);
      }

      const running = status?.running === true;
      const lastText = status?.last?.action
        ? `${status.last.ok ? t('lastOk') : t('lastFail')} · ${status.last.action} · ${timeOf(status.last.at)}${status.last.durationMs ? ` · ${(status.last.durationMs / 1000).toFixed(1)}s` : ''}`
        : t('never');

      const output = running && log.lines.length > 0
        ? log.lines.join('\n')
        : (lines.length === 0 ? t('empty') : lines.join('\n'));
      const source = running && log.lines.length > 0
        ? `logs/${log.file}`
        : t('output');

      const latest = metrics.series[metrics.series.length - 1];
      const latestDaily = metrics.daily[metrics.daily.length - 1];
      const totalBytes = metrics.daily.reduce((sum, item) => sum + item.bytes, 0);
      const avgLat = metrics.series.length > 0
        ? Math.round(metrics.series.reduce((sum, item) => sum + item.lat, 0) / metrics.series.length)
        : 0;
      const updatedText = updatedAt === null
        ? '—'
        : (() => {
            const at = new Date(updatedAt);
            const pad = (value) => String(value).padStart(2, '0');
            return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
          })();

      return h('section', { className: 'vw-panel' },
        h('div', { className: 'vw-head' },
          h('h1', null, t('title')),
          h('div', { className: 'vw-headRight' },
            h('span', null, `${t('updatedAt')} ${updatedText}`),
            h('button', { className: 'vw-btn vw-refresh', onClick: refreshAll }, t('refresh'))
          )
        ),

        h('div', { className: 'vw-card' },
          h('div', { className: 'vw-status' },
            h('span', { className: `vw-dot ${busy !== null ? 'busy' : running ? 'on' : 'off'}` }),
            h('strong', null, busy !== null ? `${t('busy')} · ${busy.action}` : running ? t('running') : t('stopped')),
            h('span', { className: 'vw-tag' }, `${t('relay')} 127.0.0.1 :${status?.port ?? 17890}`),
            status?.guardPid ? h('span', { className: 'vw-tag' }, `${t('guardPid')} ${status.guardPid}`) : null
          ),
          h('div', { className: 'vw-meta' },
            h('span', null, lastText),
            status?.root
              ? h('span', null, `${status.platform === 'windows' ? 'Windows' : status.platform === 'macos' ? 'macOS' : status.platform} · ${status.root}`)
              : null
          )
        ),

h('div', { className: 'vw-kpis' },
          h(Kpi, { icon: 'traffic', label: t('todayTraffic'), value: fmtBytes(latestDaily?.bytes ?? 0), sub: latestDaily?.date ?? '—', color: '#4c8dff' }),
          h(Kpi, { icon: 'total', label: t('totalTraffic'), value: fmtBytes(totalBytes), sub: `${metrics.daily.length} ${t('days')}`, color: '#8a63d2' }),
          h(Kpi, { icon: 'latency', label: t('latencyNow'), value: latest ? `${latest.lat} ms` : '—', sub: metrics.live?.proxy ?? '', color: '#2fbf71' }),
          h(Kpi, { icon: 'speed', label: t('speedNow'), value: latest?.kbps ? `${latest.kbps} KB/s` : '—', sub: t('throughput'), color: '#e6a23c' }),
          h(Kpi, { icon: 'avg', label: t('latencyAvg'), value: avgLat ? `${avgLat} ms` : '—', sub: `${metrics.series.length} ${t('samples')}`, color: '#e05252' }),
          h(Kpi, { icon: 'link', label: t('connectivity'), value: metrics.live?.connectivity ? metrics.live.connectivity.replace(/C=|S=/g, '') : '—', sub: metrics.live?.exit ?? '', color: '#1abc9c' })
        ),

        metrics.live ? h('div', { className: 'vw-live' },
          metrics.live.node ? h('span', { className: 'vw-liveItem' }, `节点 ${metrics.live.node}`) : null,
          metrics.live.preferred ? h('span', { className: 'vw-liveItem' }, `首选 ${metrics.live.preferred}`) : null,
          metrics.live.exit ? h('span', { className: 'vw-liveItem' }, `出口 ${metrics.live.exit}`) : null,
          metrics.live.connectivity ? h('span', { className: 'vw-liveItem' }, `连通 ${metrics.live.connectivity}`) : null,
          metrics.live.connections ? h('span', { className: 'vw-liveItem' }, `连接 ${metrics.live.connections}`) : null
        ) : null,

        h('div', { className: 'vw-charts' },
          h('div', { className: 'vw-card' },
            h('div', { className: 'vw-chartHead' },
              h('h2', null, t('heatTitle')),
              h(HeatLegend)
            ),
            h(Heat, { daily: metrics.daily })
          ),
          h('div', { className: 'vw-card' },
            h('div', { className: 'vw-chartHead' },
              h('h2', null, t('hourTitle')),
              h('span', { className: 'vw-sub' }, fmtBytes(metrics.hourly.filter((item) => item.key.startsWith(localDate(0))).reduce((sum, item) => sum + item.bytes, 0)))
            ),
            h(TrendHourly, { hourly: metrics.hourly })
          ),
          h('div', { className: 'vw-card' },
            h('div', { className: 'vw-chartHead' },
              h('h2', null, t('latencyTitle')),
              h('span', { className: 'vw-sub' }, `${latest?.lat ?? '—'} ms`)
            ),
            h(Latency, { series: metrics.series })
          ),
          h('div', { className: 'vw-card' },
            h('div', { className: 'vw-chartHead' },
              h('h2', null, t('dailyTitle')),
              h('span', { className: 'vw-sub' }, latestDaily ? fmtBytes(latestDaily.bytes) : '—')
            ),
            h(DailyList, { daily: metrics.daily })
          )
        ),

        h('div', { className: 'vw-card' },
          h('h2', null, t('actions')),
          h('div', { className: 'vw-grid' },
            h('button', { className: 'vw-btn primary', disabled: busy !== null || running, onClick: () => act('start') }, t('start')),
            h('button', { className: 'vw-btn', disabled: busy !== null || !running, onClick: () => act('stop') }, t('stop')),
            h('button', { className: 'vw-btn', disabled: busy !== null, onClick: () => act('traffic') }, t('traffic')),
            h('button', { className: 'vw-btn', disabled: busy !== null, onClick: () => act('restore') }, t('restore'))
          ),
          error !== '' ? h('div', { className: 'vw-err' }, error) : null
        ),

        h('div', { className: 'vw-card' },
          h('h2', null, t('push')),
          h('div', { className: 'vw-row' },
            h('input', {
              className: 'vw-input',
              value: message,
              placeholder: t('pushMessage'),
              onChange: (event) => setMessage(event.target.value),
            }),
            h('button', {
              className: 'vw-btn',
              disabled: busy !== null,
              onClick: () => submit('/push', { message }),
            }, t('push'))
          )
        ),

        h('div', { className: 'vw-card' },
          h('h2', null, t('proxy')),
          h('div', { className: 'vw-row' },
            h('input', {
              className: 'vw-input',
              value: command,
              placeholder: t('proxyCommand'),
              onChange: (event) => setCommand(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter' && command.trim() !== '') submit('/run', { command });
              },
            }),
            h('button', {
              className: 'vw-btn',
              disabled: busy !== null || command.trim() === '',
              onClick: () => submit('/run', { command }),
            }, t('run'))
          )
        ),

        h('div', { className: 'vw-card' },
          h('h2', null, source),
          h('pre', { className: 'vw-pre' }, output)
        )
      );
    }

    /* ------------------------------------------------------------------ */
    /* 注册                                                                 */
    /* ------------------------------------------------------------------ */
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const localeService = ctx.locale;
        const t = localeService && typeof localeService.bind === 'function'
          ? localeService.bind(NS)
          : (key) => zh[key] ?? key;

        if (localeService && typeof localeService.register === 'function') {
          ctx.effect(() => localeService.register(NS, { zh, en }), 'vpn-watchdog: dictionaries');
        }

        ctx.effect(() => {
          ensureStyles();
          return () => {
            document.getElementById(STYLE_ID)?.remove();
          };
        }, 'vpn-watchdog: styles');

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 17,
          locale: NS,
          label: () => t('panel')
        }, PanelIcon));

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ t })
        }, VpnPanel));

      }
    };
  }
});