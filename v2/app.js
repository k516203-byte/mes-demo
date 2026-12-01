'use strict';
/* =====================================================================
   生產管理系統 Demo（第一階段：QR 掃碼報工）v0.3
   - 純前端；有設定 Firebase 時資料存在雲端，手機報工、電腦看板即時同步
     （沒設定時資料存在瀏覽器 localStorage，只有同一台電腦的視窗會同步）
   - 手機可用鏡頭掃 QR Code（需 https）
   - 條碼槍 = 鍵盤輸入 + Enter，QR 內容只用英數字
   v0.3 新增：SVG 圖示、下班自動暫停＋異常紀錄、合併報工（套料）、部分完成、交班
   ===================================================================== */

const KEY = 'mes_demo_v4';
const STATION_KEY = 'mes_station';
const MIN = 60000, HOUR = 3600000, DAY = 86400000;

/* ---------- 基本設定 ---------- */
const PROC = {
  LASER: { name: '雷射切割', type: 'LASER' },
  BEND:  { name: '折彎',     type: 'BEND' },
  WELD:  { name: '焊接',     type: 'WELD' },
  TAP:   { name: '攻牙',     type: 'TAP' },
  PAINT: { name: '外包烤漆', type: null, outsource: true },
};
const TYPE_NAME = { LASER: '雷射切割', BEND: '折彎', WELD: '焊接', TAP: '攻牙' };
const ACTIONS = { SETUP: '開始準備', RUN: '開始加工', RESUME: '繼續', PART: '部分完成', HANDOVER: '交班', DONE: '完成', CANCEL: '取消／登出' };
const ACTION_ICON = { SETUP: 'wrench', RUN: 'play', RESUME: 'resume', PART: 'pie', HANDOVER: 'handover', DONE: 'done', CANCEL: 'cancel' };
const REASON_ICON = { WAIT_MAT: 'package', BREAKDOWN: 'alert', CALLED: 'user', BREAK: 'coffee', WAIT_QC: 'search', OFFWORK: 'moon' };
const MODE_NAME = { setup: '準備中', run: '加工中', pause: '暫停中' };
const MODE_ICON = { setup: 'wrench', run: 'play', pause: 'pause' };
const MODE_TAG = { run: 'c-run', setup: 'c-setup', pause: 'c-pause' };
const FLAG_NAME = { long: '單段時間過長', offwork: '含下班自動暫停' };

// 示範用零件族（之後換成工廠真實資料）
const FAMILIES = [
  { part: '電箱側板', drawing: 'EB-120', material: 'SPCC', thick: 1.2, customer: '甲公司', qty: [10, 60],
    steps: ['LASER', 'BEND', 'PAINT'], p: { LASER: [15, 0.8], BEND: [30, 1.2] } },
  { part: '固定支架', drawing: 'BR-205', material: 'SPCC', thick: 2.0, customer: '乙公司', qty: [20, 200],
    steps: ['LASER', 'BEND', 'TAP'], p: { LASER: [12, 0.4], BEND: [25, 0.5], TAP: [10, 0.6] } },
  { part: '不鏽鋼蓋板', drawing: 'CV-310', material: 'SUS304', thick: 1.5, customer: '丙公司', qty: [5, 30],
    steps: ['LASER', 'BEND', 'WELD'], p: { LASER: [18, 1.5], BEND: [35, 2.0], WELD: [20, 6.0] } },
  { part: '機架底座', drawing: 'FR-450', material: 'SS400', thick: 3.0, customer: '丁公司', qty: [2, 10],
    steps: ['LASER', 'BEND', 'WELD', 'PAINT'], p: { LASER: [20, 4.0], BEND: [40, 5.0], WELD: [25, 35] } },
  { part: '鋁擋板', drawing: 'AL-088', material: 'AL5052', thick: 2.0, customer: '甲公司', qty: [10, 80],
    steps: ['LASER', 'BEND'], p: { LASER: [15, 0.7], BEND: [28, 0.9] } },
];
const DEFAULT_WORKER = { L1: 'E01', B1: 'E02', B2: 'E04', W1: 'E03', T1: 'E05' };

/* ---------- 小工具 ---------- */
const $ = s => document.querySelector(s);
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const pad = n => String(n).padStart(2, '0');
const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const md = t => { const d = new Date(t); return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}`; };
const hm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const sumBy = (arr, k) => arr.reduce((a, x) => a + (typeof k === 'function' ? k(x) : x[k]), 0);
function fmtMin(sec) {
  const m = Math.round(sec / 60);
  if (m < 60) return m + ' 分';
  return Math.floor(m / 60) + ' 時 ' + pad(m % 60) + ' 分';
}
function fmtHMS(sec) {
  sec = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(sec / 3600))}:${pad(Math.floor(sec % 3600 / 60))}:${pad(sec % 60)}`;
}
function fmtPer(sec) { // 單件工時
  if (!isFinite(sec) || sec < 1) return '—';
  return sec < 60 ? Math.round(sec) + ' 秒' : (sec / 60).toFixed(1) + ' 分';
}
function mulberry32(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function qrSvg(text) {
  if (typeof qrcode === 'undefined') return `<div class="qr-missing">QR 需連網載入<br>${h(text)}</div>`;
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

/* ---------- 資料 ---------- */
let S;
const mach = id => S.machines.find(m => m.id === id);
const work = id => S.workers.find(w => w.id === id);
const order = id => S.orders.find(o => o.id === id);
const reasonName = id => (S.reasons.find(r => r.id === id) || {}).name || id;
const pname = p => PROC[p] ? PROC[p].name : p;

function newOrderId(st, t) {
  const d = new Date(t), k = `${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  st.seq[k] = (st.seq[k] || 0) + 1;
  return `WO-${k}-${String(st.seq[k]).padStart(3, '0')}`;
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.version === 4) return s; } catch (e) { }
  const s = buildSeed(); localStorage.setItem(KEY, JSON.stringify(s)); return s;
}
function save() {
  const json = JSON.stringify(S);
  localStorage.setItem(KEY, json);
  if (SYNC.ref) SYNC.ref.set({ json, by: CLIENT_ID, at: firebase.database.ServerValue.TIMESTAMP }).catch(e => syncStatus('err', '雲端寫入失敗：' + e.message));
}

/* ---------- 雲端同步（Firebase Realtime Database）----------
   有填 firebase-config.js → 所有裝置共用同一份資料，手機報工、電腦看板即時更新
   沒填 → 跟以前一樣只存在本機瀏覽器
   整份資料存成一個 JSON 字串，後寫入的覆蓋先寫入的（Demo 用，一台報一台看沒問題） */
const CLIENT_ID = Math.random().toString(36).slice(2, 10);
const SYNC = { ref: null, ready: false };
function syncStatus(state, text) {
  const el = $('#sync'); if (!el) return;
  el.className = 'sync ' + state; el.textContent = text;
}
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('無法載入 ' + src)); document.head.appendChild(s); });
}
async function startCloud(cfg) {
  $('#app').innerHTML = '<div class="card loading">連線雲端資料庫中…</div>';
  syncStatus('wait', '雲端連線中…');
  const V = 'https://www.gstatic.com/firebasejs/10.12.2/';
  await loadScript(V + 'firebase-app-compat.js');
  await loadScript(V + 'firebase-database-compat.js');
  firebase.initializeApp(cfg);
  const db = firebase.database();
  db.ref('.info/connected').on('value', s => {
    if (s.val()) syncStatus('ok', '雲端同步中（房間：' + window.FIREBASE_ROOM + '）');
    else if (SYNC.ready) syncStatus('err', '雲端斷線，恢復後自動補傳');
  });
  SYNC.ref = db.ref('mes/' + window.FIREBASE_ROOM);
  SYNC.ref.on('value', snap => {
    const v = snap.val();
    let s = null;
    try { s = v && v.json ? JSON.parse(v.json) : null; } catch (e) { }
    if (!SYNC.ready) {
      SYNC.ready = true;
      if (s && s.version === 4) { S = s; localStorage.setItem(KEY, v.json); }
      else { S = buildSeed(); save(); } // 雲端還沒有資料 → 第一台裝置放入示範資料
      autoOffwork(); autoLogout();
      return render();
    }
    if (!s || s.version !== 4 || v.by === CLIENT_ID) return; // 自己剛寫入的回音
    S = s; localStorage.setItem(KEY, v.json);
    remoteRender();
  }, e => {
    $('#app').innerHTML = `<div class="card loading err">無法讀取雲端資料庫：${h(e.message)}<br><span class="muted small">請確認 Firebase 資料庫規則允許讀寫 mes/ 路徑</span></div>`;
    syncStatus('err', '雲端讀取被拒');
  });
}
function remoteRender() { // 別台裝置改了資料：正在輸入時先不重畫，避免打斷
  if ((page() === 'orders' && ORD.form) || (page() === 'station' && ST.qty) || typing()) return;
  render();
}

/* ---------- 示範資料（約 3 個月歷史 + 今天的現場狀況） ---------- */
function buildSeed() {
  const now = Date.now(), rnd = mulberry32(20261130);
  const R = (a, b) => a + (b - a) * rnd(), RI = (a, b) => Math.floor(R(a, b + 1));
  const st = {
    version: 4,
    settings: { shiftEnd: '17:30', maxSegHours: 4, idleLogoutMin: 30 },
    machines: [
      { id: 'L1', name: '雷射切割機 1號', type: 'LASER' },
      { id: 'B1', name: 'NC 折彎機 1號', type: 'BEND' },
      { id: 'B2', name: 'NC 折彎機 2號', type: 'BEND' },
      { id: 'W1', name: '氬焊工作站 1', type: 'WELD' },
      { id: 'T1', name: '攻牙機 1號', type: 'TAP', noSetup: true },
    ],
    workers: [
      { id: 'E01', name: '阿明' }, { id: 'E02', name: '阿華' }, { id: 'E03', name: '阿德' },
      { id: 'E04', name: '小陳' }, { id: 'E05', name: '老王' },
    ],
    reasons: [
      { id: 'WAIT_MAT', name: '等料' }, { id: 'BREAKDOWN', name: '機台故障' }, { id: 'CALLED', name: '被叫走' },
      { id: 'BREAK', name: '休息' }, { id: 'WAIT_QC', name: '等首件確認' },
      { id: 'OFFWORK', name: '下班（系統自動）', system: true },
    ],
    orders: [], records: [], active: {}, logins: {}, seq: {},
  };
  const mOf = type => st.machines.filter(m => m.type === type);
  const fam = name => FAMILIES.find(f => f.part === name);

  function mkOrder(f, qty, created, due) {
    const o = {
      id: newOrderId(st, created), customer: f.customer, part: f.part, drawing: f.drawing, material: f.material,
      thick: f.thick, qty, due: ymd(due), created, status: 'open', steps: f.steps.map(p => ({ proc: p, status: 'pending' })),
    };
    st.orders.push(o); return o;
  }
  function addRecord(o, idx, mid, wid, start, setupMin, runMin, pauses = [], ng = 0, extra = {}) {
    const pauseSec = sumBy(pauses, 'sec');
    const r = {
      id: 'R' + (st.records.length + 1), orderId: o.id, stepIdx: idx, proc: o.steps[idx].proc, machineId: mid, workerId: wid,
      start, end: Math.round(start + (setupMin + runMin) * MIN + pauseSec * 1000),
      setupSec: Math.round(setupMin * 60), runSec: Math.round(runMin * 60), pauseSec, offSec: 0, pauses, good: o.qty - ng, ng,
      partial: false, batch: null, flags: [], reviewed: false, audit: [], ...extra,
    };
    st.records.push(r); o.steps[idx].status = 'done'; return r;
  }
  function align(t) { // 調整到上班時間 08:00–17:00，跳過週日
    let d = new Date(t);
    if (d.getHours() >= 17) d = new Date(dayStart(t) + DAY + 8 * HOUR + R(0, 40) * MIN);
    else if (d.getHours() < 8) d = new Date(dayStart(t) + 8 * HOUR + R(0, 40) * MIN);
    if (d.getDay() === 0) d = new Date(d.getTime() + DAY);
    return d.getTime();
  }
  function simStep(o, idx, f, t) {
    const p = o.steps[idx].proc;
    if (PROC[p].outsource) { o.steps[idx].status = 'done'; return t + R(1.5, 3) * DAY; }
    const ms = mOf(PROC[p].type), m = ms[RI(0, ms.length - 1)];
    const wid = rnd() < 0.8 ? DEFAULT_WORKER[m.id] : st.workers[RI(0, st.workers.length - 1)].id;
    const [su, pp] = f.p[p];
    const setup = su * R(0.7, 1.4), run = pp * o.qty * R(0.85, 1.25);
    const pauses = rnd() < 0.3 ? [{ reason: st.reasons[RI(0, 4)].id, sec: Math.round(R(5, 40) * 60) }] : [];
    const ng = rnd() < 0.25 ? RI(1, Math.max(1, Math.ceil(o.qty * 0.05))) : 0;
    return addRecord(o, idx, m.id, wid, align(t), setup, run, pauses, ng).end;
  }

  // 歷史工單（約 90 天前 ～ 10 天前）
  for (let i = 0; i < 64; i++) {
    const f = FAMILIES[RI(0, FAMILIES.length - 1)];
    const created = align(dayStart(now) - Math.round(92 - i * 1.3) * DAY + R(8, 15) * HOUR);
    const o = mkOrder(f, RI(f.qty[0], f.qty[1]), created, created + RI(7, 14) * DAY);
    let t = created + R(1, 20) * HOUR;
    for (let k = 0; k < o.steps.length; k++) t = simStep(o, k, f, t) + R(0.5, 18) * HOUR;
    o.status = 'closed'; o.closedAt = t;
  }

  // 目前的現場狀況
  const seg = (mode, a, b, reason) => ({ mode, start: now - a * MIN, end: b == null ? undefined : now - b * MIN, reason });
  function setActive(mid, items, wid, segs) {
    items.forEach(([o, i]) => o.steps[i].status = 'active');
    st.active[mid] = {
      items: items.map(([o, i]) => ({ orderId: o.id, stepIdx: i })), workerId: wid, state: segs[segs.length - 1].mode,
      lastMode: [...segs].reverse().find(s => s.mode !== 'pause').mode, start: segs[0].start, segments: segs,
    };
  }
  // H：今天剛結案
  const oH = mkOrder(fam('鋁擋板'), 50, now - 3 * DAY, now + 2 * DAY);
  addRecord(oH, 0, 'L1', 'E01', now - 390 * MIN, 14, 36);
  addRecord(oH, 1, 'B2', 'E04', now - 290 * MIN, 27, 44, [], 1);
  oH.status = 'closed'; oH.closedAt = now - 210 * MIN;
  // G：已逾期；攻牙昨天開工後忘了結束 → 下班時系統自動暫停
  const oG = mkOrder(fam('固定支架'), 60, now - 8 * DAY, now - DAY);
  addRecord(oG, 0, 'L1', 'E01', now - 4 * DAY, 11, 26);
  addRecord(oG, 1, 'B2', 'E04', now - 2.5 * DAY, 24, 33, [{ reason: 'WAIT_MAT', sec: 1500 }]);
  const y = dayStart(now) - DAY;
  setActive('T1', [[oG, 2]], 'E05', [{ mode: 'setup', start: y + 15.6 * HOUR, end: y + 16 * HOUR }, { mode: 'run', start: y + 16 * HOUR }]);
  // F：外包烤漆中；折彎那筆忘了按完成（加工 6 小時多）→ 待確認
  const oF = mkOrder(fam('電箱側板'), 20, now - 5 * DAY, now + 2 * DAY);
  addRecord(oF, 0, 'L1', 'E01', now - 3 * DAY, 16, 17);
  addRecord(oF, 1, 'B1', 'E02', now - 2 * DAY, 31, 385, [], 0, { flags: ['long'] });
  oF.steps[2].status = 'active'; oF.steps[2].sentAt = now - 1.2 * DAY;
  // C：焊接暫停（等料）
  const oC = mkOrder(fam('不鏽鋼蓋板'), 12, now - 4 * DAY, now + 2 * DAY);
  addRecord(oC, 0, 'L1', 'E01', now - 50 * HOUR, 19, 18);
  addRecord(oC, 1, 'B2', 'E04', now - 24 * HOUR, 33, 25);
  setActive('W1', [[oC, 2]], 'E03', [seg('setup', 60, 45), seg('run', 45, 15), seg('pause', 15, null, 'WAIT_MAT')]);
  // A：折彎加工中
  const oA = mkOrder(fam('電箱側板'), 40, now - 2 * DAY, now + 3 * DAY);
  addRecord(oA, 0, 'L1', 'E01', now - 26 * HOUR, 16, 33);
  setActive('B1', [[oA, 1]], 'E02', [seg('setup', 55, 35), seg('run', 35, null)]);
  // D：交期明天，還剩 3 站 → 可能延遲
  const oD = mkOrder(fam('機架底座'), 4, now - 2 * DAY, now + DAY);
  addRecord(oD, 0, 'L1', 'E01', now - 210 * MIN, 22, 17, [{ reason: 'WAIT_QC', sec: 600 }]);
  // B + E：雷射套料，兩張工單合併報工
  const oB = mkOrder(fam('固定支架'), 120, now - DAY, now + 4 * DAY);
  const oE = mkOrder(fam('鋁擋板'), 30, now - 2 * HOUR, now + 5 * DAY);
  setActive('L1', [[oB, 0], [oE, 0]], 'E01', [seg('setup', 70, 52), seg('run', 52, null)]);
  // I：新單，尚未開工
  mkOrder(fam('不鏽鋼蓋板'), 8, now - HOUR, now + 6 * DAY);
  // 今天已登入的師傅（T1 是昨天的工作，師傅已下班登出）
  ['L1', 'B1', 'W1'].forEach(mid => st.logins[mid] = { workerId: st.active[mid].workerId, at: now - 80 * MIN, last: now - 5 * MIN });
  return st;
}

/* ---------- 工單狀態判斷 ---------- */
function curStepIdx(o) { return o.steps.findIndex(s => s.status !== 'done'); }
function activeOf(orderId, stepIdx) {
  const k = Object.keys(S.active).find(k => S.active[k].items.some(it => it.orderId === orderId && it.stepIdx === stepIdx));
  return k ? { machineId: k, job: S.active[k] } : null;
}
const stepRecords = (orderId, stepIdx) => S.records.filter(r => r.orderId === orderId && r.stepIdx === stepIdx);
const reportedQty = (orderId, stepIdx) => sumBy(stepRecords(orderId, stepIdx), 'good');
const jobLabel = job => job.items.map(it => it.orderId).join('、');
function orderFlag(o) {
  if (o.status === 'closed') return { t: '已結案', c: 'c-gray' };
  const daysLeft = Math.round((parseYmd(o.due) - dayStart(Date.now())) / DAY);
  const remain = o.steps.filter(s => s.status !== 'done').length;
  if (daysLeft < 0) return { t: `已逾期 ${-daysLeft} 天`, c: 'c-bad' };
  if (daysLeft === 0) return { t: '今日到期', c: 'c-warn' };
  if (remain > daysLeft + 1) return { t: '可能延遲', c: 'c-warn' };
  return { t: '正常', c: 'c-ok' };
}
function stepsHtml(o) {
  const ci = curStepIdx(o);
  return `<div class="steps">${o.steps.map((s, i) => {
    let cls = '', label = pname(s.proc);
    if (s.status === 'done') { cls = 'done'; label = ic('check') + label; }
    else if (i === ci) {
      const a = activeOf(o.id, i);
      if (a) { cls = 'live'; label += '・' + MODE_NAME[a.job.state].replace('中', ''); }
      else if (s.status === 'active' && PROC[s.proc].outsource) { cls = 'live'; label += '・外包中'; }
      else cls = 'cur';
    }
    return `<span class="step ${cls}">${label}</span>`;
  }).join('<span class="muted">›</span>')}</div>`;
}
// 即時計時元素：base 秒 + (since 起算)
function timerSpan(baseSec, since, fmt = 'min') {
  return `<span class="tick" data-base="${Math.round(baseSec)}" ${since ? `data-since="${since}"` : ''} data-fmt="${fmt}"></span>`;
}
const isOff = g => g.mode === 'pause' && g.reason === 'OFFWORK';
function liveTimers(job) { // 準備／加工／暫停（不含下班）即時計時
  const closed = { setup: 0, run: 0, pause: 0 };
  const segs = job.segments, last = segs[segs.length - 1];
  for (const g of segs) if (g.end && !isOff(g)) closed[g.mode] += (g.end - g.start) / 1000;
  const live = last.end || isOff(last) ? null : last;
  const t = m => timerSpan(closed[m], live && live.mode === m ? live.start : null);
  return { setup: t('setup'), run: t('run'), pause: t('pause'), last };
}
function jobWarn(job) { // 進行中的異常
  const last = job.segments[job.segments.length - 1];
  if (isOff(last)) return { t: `下班自動暫停（${md(last.start)} ${hm(last.start)}）`, c: 'c-warn' };
  if (Date.now() - last.start > S.settings.maxSegHours * HOUR) return { t: `${MODE_NAME[last.mode].replace('中', '')}已超過 ${S.settings.maxSegHours} 小時`, c: 'c-bad' };
  return null;
}
const pendingReview = () => S.records.filter(r => r.flags && r.flags.length && !r.reviewed);
const reviewCount = () => pendingReview().length + Object.values(S.active).filter(jobWarn).length;
function recTags(rs) { // 報工紀錄的標記
  const t = [];
  if (rs.some(r => r.batch)) t.push(`<span class="tag c-setup">${ic('layers', 'sm')} 合併</span>`);
  if (rs.length > 1 || rs.some(r => r.partial)) t.push('<span class="tag c-gray">分段</span>');
  if (rs.some(r => r.flags?.length && !r.reviewed)) t.push(`<span class="tag c-bad">${ic('alert', 'sm')} 待確認</span>`);
  if (rs.some(r => r.audit?.length)) t.push(`<span class="tag c-ok">${ic('edit', 'sm')} 已處理</span>`);
  return t.join(' ');
}

/* ---------- 下班自動暫停 ---------- */
function shiftEndAfter(t) {
  const [hh, mm] = S.settings.shiftEnd.split(':').map(Number);
  let se = dayStart(t) + hh * HOUR + mm * MIN;
  if (t >= se) se += DAY;
  return se;
}
function autoOffwork() {
  const now = Date.now(); let changed = false;
  for (const job of Object.values(S.active)) {
    const last = job.segments[job.segments.length - 1];
    if (last.end || isOff(last)) continue;
    const se = shiftEndAfter(last.start);
    if (now < se) continue;
    last.end = se;
    job.segments.push({ mode: 'pause', start: se, reason: 'OFFWORK', auto: true });
    job.state = 'pause'; changed = true;
  }
  if (changed) save();
  return changed;
}

/* =====================================================================
   報工站（v0.4 簡化流程）
   - 上班掃一次識別證登入，之後每張工單不用再掃
   - 掃工單 = 開始準備（不分準備的機台直接開始加工）
   - 準備中再掃其他工單 = 套料合併
   - 再掃一次同一張工單 = 完成，數量已帶入，Enter 一次送出
   ===================================================================== */
const ST = { orders: [], msg: null, qty: null, lastScan: null };
function stationMachine() {
  const id = localStorage.getItem(STATION_KEY);
  return mach(id) ? id : S.machines[0].id;
}
const loginOf = mid => S.logins[mid] || null;
function touchLogin(mid) { if (S.logins[mid]) S.logins[mid].last = Date.now(); }
function autoLogout() { // 下班或閒置太久自動登出
  const now = Date.now(); let changed = false;
  for (const [mid, lg] of Object.entries(S.logins)) {
    const idle = !S.active[mid] && now - lg.last > S.settings.idleLogoutMin * MIN;
    if (idle || now >= shiftEndAfter(lg.at)) { delete S.logins[mid]; changed = true; }
  }
  if (changed) save();
  return changed;
}
function normalize(raw) { // 全形轉半形（中文輸入法開著時常見）
  return raw.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/　/g, ' ').trim().toUpperCase();
}
let AC;
function beep(ok) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const play = (f, t0, d) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.value = 0.05; o.connect(g); g.connect(AC.destination); o.start(AC.currentTime + t0); o.stop(AC.currentTime + t0 + d); };
    if (ok) play(1300, 0, 0.08); else { play(280, 0, 0.15); play(280, 0.22, 0.15); }
  } catch (e) { }
}
function captureQty() { // 重畫前保留已輸入的數量
  if (!ST.qty) return;
  const vals = [];
  for (let i = 0; $(`#qg-${i}`); i++) vals.push({ g: $(`#qg-${i}`).value, n: $(`#qn-${i}`).value });
  if (vals.length) ST.qty.vals = vals;
}
function say(type, text) {
  ST.msg = { type, text, at: Date.now() };
  beep(type !== 'err');
  captureQty();
  if (page() === 'station') render();
}
const ok = t => say('ok', t), fail = t => say('err', t), info = t => say('info', t);

function stepFor(o, m) {
  const idx = curStepIdx(o);
  if (idx < 0) return { err: `${o.id} 已全部完成` };
  const s = o.steps[idx];
  if (PROC[s.proc].type === m.type) return { idx };
  const later = o.steps.findIndex((x, i) => i > idx && PROC[x.proc].type === m.type);
  if (later >= 0) return { err: `${o.id}：上一站「${pname(s.proc)}」還沒完成，不能先做「${pname(o.steps[later].proc)}」` };
  return { err: `${o.id} 沒有「${TYPE_NAME[m.type]}」工序（目前在：${pname(s.proc)}）` };
}
function checkWO(o, m) { // 回傳 { idx } 或 { err }
  if (o.status === 'closed') return { err: `${o.id} 已結案` };
  const r = stepFor(o, m);
  if (r.err) return r;
  const other = activeOf(o.id, r.idx);
  if (other) return { err: `${o.id} 的「${pname(o.steps[r.idx].proc)}」正在 ${mach(other.machineId).name} 進行中` };
  return r;
}

function handleScan(raw) {
  const code = normalize(raw);
  if (!code) return;
  const m = mach(stationMachine()), now = Date.now();
  autoLogout();
  // 5 秒內重複掃同一張 → 忽略（避免連掃兩次就完成）
  if (ST.lastScan && ST.lastScan.code === code && now - ST.lastScan.at < 5000) { ST.lastScan.at = now; return info('重複掃描，已忽略'); }
  ST.lastScan = { code, at: now };
  touchLogin(m.id);
  if (ST.qty) { // 輸入數量時掃到條碼
    if (code === 'ACT:CANCEL') { ST.qty = null; return info('已取消，計時繼續'); }
    return fail('請先輸入數量按 Enter，或掃「取消」返回');
  }
  if (/^WO-/.test(code)) return scanWO(code, m);
  const i = code.indexOf(':');
  const kind = i < 0 ? code : code.slice(0, i), val = i < 0 ? '' : code.slice(i + 1);
  switch (kind) {
    case 'MC': {
      const mm = mach(val); if (!mm) return fail('找不到機台 ' + val);
      localStorage.setItem(STATION_KEY, mm.id); ST.orders = [];
      return ok(`本工作站切換為：${mm.name}${loginOf(mm.id) ? `（${work(loginOf(mm.id).workerId).name} 已登入）` : ''}`);
    }
    case 'EMP': return scanBadge(val, m);
    case 'WO': return scanWO(val, m);
    case 'ACT': return doAction(val, m);
    case 'PAUSE': return doPause(val, m);
  }
  fail('無法辨識的條碼：' + code);
}
function scanBadge(wid, m) {
  const w = work(wid); if (!w) return fail('找不到師傅 ' + wid);
  const now = Date.now();
  S.logins[m.id] = { workerId: w.id, at: now, last: now }; save();
  const job = S.active[m.id];
  if (job && job.workerId !== w.id) return ok(`${w.name} 已登入　→ 要接手 ${work(job.workerId).name} 的工作，請掃「交班」`);
  if (job) return ok(`${w.name} 已登入`);
  if (ST.orders.length) { const ids = ST.orders; ST.orders = []; return startJob(m, ids, m.noSetup ? 'run' : 'setup'); }
  ok(`${w.name} 已登入（整個班有效）　→ 掃工單就開始`);
}
function scanWO(id, m) {
  const o = order(id);
  if (!o) return fail('找不到工單 ' + id);
  const job = S.active[m.id];
  if (job) {
    if (job.items.some(it => it.orderId === o.id)) { // 再掃一次同一張 = 完成
      ST.qty = { mode: 'done', at: Date.now(), focus: 0 };
      return info(`完成 ${jobLabel(job)}：確認數量後按 Enter`);
    }
    if (job.state === 'setup') { // 準備中再掃其他工單 = 套料合併
      const r = checkWO(o, m);
      if (r.err) return fail(r.err);
      job.items.push({ orderId: o.id, stepIdx: r.idx });
      o.steps[r.idx].status = 'active'; save();
      return ok(`加入合併：${o.id} ${o.part}（目前 ${job.items.length} 張，工時依數量分攤）`);
    }
    return fail(`本機正在做 ${jobLabel(job)}，請先再掃一次該工單完成`);
  }
  const r = checkWO(o, m);
  if (r.err) return fail(r.err);
  if (!loginOf(m.id)) { // 還沒登入：先記住工單，掃識別證後自動開始
    if (!ST.orders.includes(o.id)) ST.orders.push(o.id);
    return ok(`工單 ${o.id}｜${o.part}　→ 請掃師傅識別證（掃完自動開始）`);
  }
  startJob(m, [o.id], m.noSetup ? 'run' : 'setup');
}
function startJob(m, ids, mode) {
  const lg = loginOf(m.id);
  if (!lg) return fail('請先掃描師傅識別證');
  const items = [];
  for (const id of ids) {
    const o = order(id), r = checkWO(o, m);
    if (r.err) return fail(r.err);
    items.push({ orderId: o.id, stepIdx: r.idx });
  }
  const now = Date.now();
  S.active[m.id] = { items, workerId: lg.workerId, state: mode, lastMode: mode, start: now, segments: [{ mode, start: now }] };
  items.forEach(it => order(it.orderId).steps[it.stepIdx].status = 'active');
  save();
  const o = order(items[0].orderId);
  const what = `${items.length > 1 ? `合併 ${items.length} 張` : o.id + ' ' + o.part}｜${pname(o.steps[items[0].stepIdx].proc)}｜${work(lg.workerId).name}`;
  if (mode === 'setup') return ok(`${what}：開始準備　→ 準備好掃「開始加工」`);
  ok(`${what}：開始加工　→ 做完再掃一次工單`);
}
function transition(job, mode, reason) {
  const now = Date.now(), last = job.segments[job.segments.length - 1];
  if (!last.end) last.end = now;
  job.segments.push({ mode, start: now, reason });
  job.state = mode;
  if (mode !== 'pause') job.lastMode = mode;
}
function doAction(a, m) {
  const job = S.active[m.id];
  if (a === 'CANCEL') {
    ST.orders = [];
    if (!job && loginOf(m.id)) { const n = work(loginOf(m.id).workerId).name; delete S.logins[m.id]; save(); return info(`${n} 已登出`); }
    return info('已清除掃描中的工單');
  }
  if (a === 'SETUP' || a === 'RUN') {
    const mode = a === 'SETUP' ? 'setup' : 'run';
    if (job) {
      if (job.state === mode) return info(`已經是「${MODE_NAME[mode]}」`);
      transition(job, mode); save();
      return ok(mode === 'setup' ? '回到準備（看圖、調機、換模）' : '開始加工，計時中　→ 做完再掃一次工單');
    }
    if (!ST.orders.length) return fail('請先掃工單（掃工單就會開始）');
    const ids = ST.orders; ST.orders = [];
    return startJob(m, ids, mode);
  }
  if (a === 'RESUME') {
    if (!job) return fail('本機沒有進行中的工單');
    if (job.state !== 'pause') return info('目前不是暫停狀態');
    transition(job, job.lastMode || 'run'); save();
    return ok(`繼續${job.state === 'setup' ? '準備' : '加工'}`);
  }
  if (a === 'DONE' || a === 'PART') {
    if (!job) return fail('本機沒有進行中的工單');
    ST.qty = { mode: a === 'DONE' ? 'done' : 'part', at: Date.now(), focus: 0 };
    return info(a === 'DONE' ? '確認數量後按 Enter' : '請輸入到目前為止完成的數量');
  }
  if (a === 'HANDOVER') {
    if (!job) return fail('本機沒有進行中的工單');
    const lg = loginOf(m.id);
    if (!lg || lg.workerId === job.workerId || Date.now() - lg.at > 2 * MIN) return fail('請先掃「接手師傅」的識別證，再掃「交班」（2 分鐘內）');
    ST.qty = { mode: 'handover', at: Date.now(), focus: 0, newWorker: lg.workerId };
    return info(`交班：請輸入 ${work(job.workerId).name} 交班前完成的數量`);
  }
  fail('未知的動作：' + a);
}
function doPause(rid, m) {
  const job = S.active[m.id];
  if (!job) return fail('本機沒有進行中的工單');
  const r = S.reasons.find(x => x.id === rid);
  if (!r || r.system) return fail('未知的暫停原因 ' + rid);
  const last = job.segments[job.segments.length - 1];
  if (job.state === 'pause' && last.reason === rid) return info(`已經是暫停：${r.name}`);
  transition(job, 'pause', rid); save();
  ok(`暫停：${r.name}　→ 回來後請掃「繼續」`);
}

// 把目前這一段工時寫成報工紀錄（完成／部分完成／交班 共用）
function commitPortion(m, job, qtys, mode, at, newWorker) {
  const last = job.segments[job.segments.length - 1];
  const lastReason = last.reason;
  if (!last.end) last.end = at;
  const sums = { setup: 0, run: 0, pause: 0, off: 0 }, pm = {}, flags = new Set();
  for (const g of job.segments) {
    const d = (g.end - g.start) / 1000;
    if (isOff(g)) { sums.off += d; flags.add('offwork'); continue; }
    sums[g.mode] += d;
    if (g.mode === 'pause') pm[g.reason] = (pm[g.reason] || 0) + d;
    if (d > S.settings.maxSegHours * 3600) flags.add('long');
  }
  const totalQ = sumBy(qtys, q => q.good + q.ng);
  const batch = job.items.length > 1 ? 'B' + at.toString(36) : null;
  job.items.forEach((it, i) => {
    const o = order(it.orderId), q = qtys[i];
    const share = totalQ ? (q.good + q.ng) / totalQ : 1 / job.items.length; // 合併報工依數量分攤
    S.records.push({
      id: 'R' + at.toString(36) + i, orderId: o.id, stepIdx: it.stepIdx, proc: o.steps[it.stepIdx].proc, machineId: m.id, workerId: job.workerId,
      start: job.start, end: at, setupSec: Math.round(sums.setup * share), runSec: Math.round(sums.run * share),
      pauseSec: Math.round(sums.pause * share), offSec: Math.round(sums.off * share),
      pauses: Object.entries(pm).map(([reason, sec]) => ({ reason, sec: Math.round(sec * share) })), good: q.good, ng: q.ng,
      partial: mode !== 'done', batch, share: Math.round(share * 1000) / 1000, flags: [...flags], reviewed: false, audit: [],
    });
  });
  if (mode === 'done') {
    job.items.forEach(it => { const o = order(it.orderId); o.steps[it.stepIdx].status = 'done'; if (curStepIdx(o) < 0) { o.status = 'closed'; o.closedAt = at; } });
    delete S.active[m.id];
    touchLogin(m.id); // 完成後師傅仍保持登入
  } else { // 部分完成／交班：工序繼續，從現在重新計時
    job.segments = [{ mode: job.state, start: at, reason: job.state === 'pause' ? lastReason : undefined }];
    job.start = at;
    if (mode === 'handover') job.workerId = newWorker;
  }
  save();
  return { sums, flags: [...flags], totalQ };
}
function finishQty() {
  const m = mach(stationMachine()), job = S.active[m.id];
  if (!job || !ST.qty) { ST.qty = null; return render(); }
  const num = v => parseInt(normalize(v || '0'), 10);
  const qtys = job.items.map((_, i) => ({ good: num($(`#qg-${i}`).value), ng: num($(`#qn-${i}`).value) }));
  if (qtys.some(q => !(q.good >= 0) || !(q.ng >= 0))) return fail('數量請輸入數字');
  const { mode, at, newWorker } = ST.qty;
  if (mode === 'part' && !qtys.some(q => q.good + q.ng > 0)) return fail('部分完成至少要有 1 件');
  const oldName = work(job.workerId).name;
  const items = job.items.map(it => ({ ...it }));
  const r = commitPortion(m, job, qtys, mode, at, newWorker);
  ST.qty = null;
  ST.lastScan = null;
  const base = `準備 ${fmtMin(r.sums.setup)}｜加工 ${fmtMin(r.sums.run)}${r.totalQ ? `｜單件 ${fmtPer(r.sums.run / r.totalQ)}` : ''}`;
  const warn = r.flags.length ? `　⚠ ${r.flags.map(f => FLAG_NAME[f]).join('、')}，已送辦公室確認` : '';
  if (mode === 'handover') return ok(`交班完成：${oldName} → ${work(newWorker).name}（${base}）${warn}`);
  if (mode === 'part') return ok(`部分完成已記錄（${base}），工序繼續計時${warn}`);
  let next = '';
  if (items.length === 1) { const o = order(items[0].orderId), n = o.steps.find(x => x.status !== 'done'); next = n ? '下一站：' + pname(n.proc) : '最後一站，工單自動結案'; }
  else next = `${items.length} 張工單一起完成，工時已依數量分攤`;
  ok(`完成！${base}　→ ${next}${warn}`);
}

function pageStation() {
  const mid = stationMachine(), m = mach(mid), job = S.active[mid], lg = loginOf(mid);
  return `
  <div class="st-head">
    <label class="row"><span class="muted">本工作站</span>
      <select id="st-machine">${S.machines.map(x => `<option value="${x.id}" ${x.id === mid ? 'selected' : ''}>${h(x.name)}</option>`).join('')}</select></label>
    <div class="ctx">
      <span class="chip ${lg ? 'login' : 'empty'}">${ic('user')} ${lg ? `<b>${h(work(lg.workerId).name)}</b> 已登入` : '<b>尚未登入</b>（上班先掃識別證）'}</span>
      ${ST.orders.length ? `<span class="chip">${ic('clipboard')} 待開始：<b>${ST.orders.join('、')}</b></span>` : ''}
      ${m.noSetup ? '<span class="chip">本機不分準備時間</span>' : ''}
    </div>
    <div class="sp"></div>
    <button class="btn cam-btn no-print" data-act="cam">${ic('scan')}${CAM.on ? '關閉鏡頭' : '用手機鏡頭掃描'}</button>
    <a class="btn ghost no-print hide-touch" href="#board" target="_blank">${ic('external')}開新視窗看老闆看板</a>
  </div>
  <div class="st-main">
    <div>
      ${jobCard(m, job)}
      ${ST.qty && job ? qtyPanel(job) : `<div class="scanbox"><input id="scan" class="scan-input" autocomplete="off" spellcheck="false" placeholder="請用條碼槍掃描 QR Code"></div>`}
      ${ST.msg ? `<div class="msg ${ST.msg.type}">${h(ST.msg.text)}<span class="t">${hm(ST.msg.at)}</span></div>` : ''}
      <div class="guide">${guideText(m, job)}</div>
    </div>
    <div class="card sim">${simPanel(m, job)}</div>
  </div>`;
}
function jobCard(m, job) {
  if (!job) return `<div class="jobcard"><div class="r1"><span class="state">閒置</span></div><div class="r2">${h(m.name)} 目前沒有進行中的工單</div></div>`;
  const os = job.items.map(it => order(it.orderId)), first = job.items[0], t = liveTimers(job), warn = jobWarn(job);
  const proc = pname(os[0].steps[first.stepIdx].proc);
  const r2 = os.length > 1
    ? `${ic('layers', 'lg')} 合併報工 ${os.length} 張${os.map(o => `<span class="more"><b>${o.id}</b>　${h(o.part)}　${o.qty} 件</span>`).join('')}`
    : `<b>${os[0].id}</b>　${h(os[0].part)}　<span style="opacity:.8">${h(os[0].drawing)}</span>　${os[0].qty} 件`;
  const stepNo = os.length > 1 ? '' : `（第 ${first.stepIdx + 1}/${os[0].steps.length} 站）`;
  return `<div class="jobcard ${job.state}">
    <div class="r1"><span class="state">${ic(t.last.reason === 'OFFWORK' ? 'moon' : MODE_ICON[job.state])} ${MODE_NAME[job.state]}${job.state === 'pause' ? '：' + h(reasonName(t.last.reason)) : ''}</span>
      <span class="bigtimer">${timerSpan(0, t.last.start, 'hms')}</span></div>
    <div class="r2">${r2}</div>
    <div class="r3">工序：${proc}${stepNo}　師傅：${h(work(job.workerId).name)}　本段開始於 ${md(job.start)} ${hm(job.start)}</div>
    <div class="r4"><span>準備 ${t.setup}</span><span>加工 ${t.run}</span><span>暫停 ${t.pause}</span></div>
    ${warn ? `<div class="warn">${ic('alert')} ${warn.t}</div>` : ''}
  </div>`;
}
function qtyPanel(job) {
  const q = ST.qty;
  const oldName = work(job.workerId).name;
  const title = { done: [ic('done', 'lg'), '完成報工'], part: [ic('pie', 'lg'), '部分完成（工序繼續計時）'], handover: [ic('handover', 'lg'), `交班：${oldName} → ${q.newWorker ? work(q.newWorker).name : ''}`] }[q.mode];
  const hint = { done: '數量已帶入剩餘件數，<b>沒問題直接按 Enter</b>；有不良才按 Tab 填不良數', part: '輸入到目前為止完成的數量，按 Enter 送出，工序繼續計時', handover: `輸入 ${oldName} 交班前完成的數量（沒有就直接 Enter）` }[q.mode];
  const rows = job.items.map((it, i) => {
    const o = order(it.orderId), done = reportedQty(o.id, it.stepIdx), rem = Math.max(0, o.qty - done);
    const dg = q.vals ? q.vals[i].g : (q.mode === 'done' ? rem : 0), dn = q.vals ? q.vals[i].n : 0;
    return `<tr><td><b>${o.id}</b> ${h(o.part)}<div class="muted small">${pname(o.steps[it.stepIdx].proc)}・訂單 ${o.qty}・已報 ${done}・剩 ${rem}</div></td>
      <td><input id="qg-${i}" class="qty-in" data-i="${i}" data-k="g" value="${h(dg)}" inputmode="numeric" autocomplete="off"></td>
      <td><input id="qn-${i}" class="qty-in" data-i="${i}" data-k="n" value="${h(dn)}" inputmode="numeric" autocomplete="off"></td></tr>`;
  }).join('');
  return `<div class="qty ${q.mode}">
    <div class="title">${title[0]} ${title[1]}</div>
    <div class="muted">${hint}${job.items.length > 1 ? '。合併報工：Enter 會跳到下一張工單，最後一張 Enter 送出；工時依數量分攤' : ''}</div>
    <table class="qtab"><thead><tr><th>工單</th><th>良品</th><th>不良</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="row" style="margin-top:12px"><button class="btn" data-act="qty-ok">${ic('check')}確認（Enter）</button><button class="btn ghost" data-act="qty-cancel">返回（繼續計時）</button></div>
  </div>`;
}
function guideText(m, job) {
  if (ST.qty) return '確認數量 → <b>Enter</b> 送出　｜　有不良按 Tab 填　｜　掃「取消」返回';
  const lg = loginOf(m.id);
  if (!job) {
    if (!lg) return '上班先掃<b>師傅識別證</b>登入（整個班只要掃一次）';
    return `掃<b>工單</b>就開始${m.noSetup ? '加工' : '準備'}　｜　套料：準備中再掃其他工單合併　｜　下班或閒置 ${S.settings.idleLogoutMin} 分鐘自動登出`;
  }
  const last = job.segments[job.segments.length - 1];
  if (isOff(last)) return '系統在下班時間自動暫停了這筆工作。回來後掃「<b>繼續</b>」；如果其實已經做完，<b>再掃一次工單</b>';
  if (job.state === 'setup') return '準備好 → 掃「<b>開始加工</b>」　｜　套料 → 再掃其他工單加入合併';
  if (job.state === 'run') return '做完 → <b>再掃一次工單</b>（Enter 確認）　｜　離開 → 掃暫停原因　｜　先轉一部分 → 部分完成　｜　換人 → 新師傅識別證＋交班';
  return '回來後，掃「<b>繼續</b>」';
}
function simPanel(m, job) {
  const b = (code, label, icon, cls = '') => `<button data-act="sim" data-code="${h(code)}" class="${cls}">${icon ? ic(icon) : ''}${h(label)}</button>`;
  const avail = S.orders.filter(o => o.status === 'open').filter(o => {
    const i = curStepIdx(o); return i >= 0 && PROC[o.steps[i].proc].type === m.type && !activeOf(o.id, i);
  });
  const mine = job ? job.items.map(it => order(it.orderId)) : [];
  const actCls = { RUN: 'a-run' };
  const main = ['RUN', 'RESUME'], more = ['SETUP', 'PART', 'HANDOVER', 'DONE', 'CANCEL'];
  return `<h3>沒有條碼槍？點按鈕代替掃描</h3>
    <h4>師傅識別證（上班掃一次）</h4><div class="btns">${S.workers.map(w => b('EMP:' + w.id, w.name, 'user')).join('')}</div>
    <h4>工單（掃一下就開始；做完再掃一次）</h4><div class="btns">${mine.map(o => b(o.id, `${o.id} ${o.part}（完成）`, 'done', 'a-done')).join('')}${avail.map(o => b(o.id, `${o.id} ${o.part}`, 'clipboard')).join('') || (mine.length ? '' : '<span class="muted small">目前沒有等待本機的工單</span>')}</div>
    <h4>常用動作</h4><div class="btns">${main.map(k => b('ACT:' + k, ACTIONS[k], ACTION_ICON[k], actCls[k] || '')).join('')}</div>
    <h4>暫停原因</h4><div class="btns">${S.reasons.filter(r => !r.system).map(r => b('PAUSE:' + r.id, r.name, REASON_ICON[r.id], 'a-pause')).join('')}</div>
    <h4>偶爾用到</h4><div class="btns">${more.map(k => b('ACT:' + k, ACTIONS[k], ACTION_ICON[k])).join('')}</div>
    <p class="muted small" style="margin-top:14px">實際使用時，這些都印成 QR 條碼卡貼在機台旁（見「條碼卡列印」）。</p>`;
}
/* ---------- 手機鏡頭掃碼 ----------
   鏡頭畫面放在 #app 外面（#cam），報工站重畫時不會被關掉 */
const TOUCH = matchMedia('(pointer: coarse)').matches;
const CAM = { on: false, q: null, last: '', lastAt: 0 };
async function startCam() {
  if (CAM.on) return;
  if (typeof Html5Qrcode === 'undefined') return fail('掃描元件沒有載入，請確認手機有連網');
  if (!window.isSecureContext) return fail('手機鏡頭只能在 https 網址使用（部署到 GitHub Pages 後即可）');
  try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); } catch (e) { } // iOS 要在點擊時先啟用聲音
  CAM.on = true; $('#cam').hidden = false; document.body.classList.add('cam-on');
  try {
    CAM.q = CAM.q || new Html5Qrcode('cam-view', { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
    await CAM.q.start({ facingMode: 'environment' },
      { fps: 10, qrbox: (w, hh) => { const s = Math.floor(Math.min(w, hh) * 0.7); return { width: s, height: s }; } },
      onCamScan, () => { });
  } catch (e) {
    await stopCam();
    fail('無法開啟鏡頭：請允許瀏覽器使用相機（' + (e && e.message || e) + '）');
  }
}
async function stopCam() {
  CAM.on = false; $('#cam').hidden = true; document.body.classList.remove('cam-on');
  if (CAM.q && CAM.q.isScanning) { try { await CAM.q.stop(); } catch (e) { } }
}
function onCamScan(text) {
  // 條碼一直在鏡頭前會每格都辨識到 → 同一個碼要離開鏡頭 2.5 秒後才算新的一次
  const now = Date.now(), same = text === CAM.last && now - CAM.lastAt < 2500;
  CAM.last = text; CAM.lastAt = now;
  if (same) return;
  if (navigator.vibrate) navigator.vibrate(80);
  handleScan(text);
}

function focusStation() {
  if (page() !== 'station' || TOUCH) return; // 手機不自動聚焦，免得一直跳出鍵盤
  const el = ST.qty ? $(`.qty-in[data-i="${ST.qty.focus || 0}"][data-k="g"]`) : $('#scan');
  if (el && document.activeElement !== el && !(ST.qty && document.activeElement && document.activeElement.classList.contains('qty-in'))) { el.focus(); if (ST.qty) el.select(); }
}

/* =====================================================================
   老闆看板
   ===================================================================== */
function pageBoard() {
  const now = Date.now(), t0 = dayStart(now);
  const open = S.orders.filter(o => o.status === 'open');
  const todayRecs = S.records.filter(r => r.end >= t0);
  let runToday = sumBy(todayRecs, 'runSec');
  Object.values(S.active).forEach(j => j.segments.filter(g => g.mode === 'run').forEach(g => runToday += Math.max(0, ((g.end ?? now) - Math.max(g.start, t0)) / 1000)));
  const busy = Object.values(S.active).filter(j => !isOff(j.segments[j.segments.length - 1])).length;
  const risk = open.filter(o => ['c-bad', 'c-warn'].includes(orderFlag(o).c));
  const sorted = [...open].sort((a, b) => a.due.localeCompare(b.due));
  const rc = reviewCount();
  return `<h1>生產看板 <span class="muted small" style="font-weight:400">即時更新・不用到現場</span></h1>
  ${rc ? `<div class="banner">${ic('alert')} 有 ${rc} 筆異常需要確認（忘記結束、下班自動暫停、時間過長）<a class="btn sm danger" href="#review">前往處理</a></div>` : ''}
  <div class="grid kpis">
    <div class="card kpi"><div class="l">機台使用中</div><div class="v">${busy}<span class="muted" style="font-size:16px"> / ${S.machines.length}</span></div><div class="s">${S.machines.length - busy} 台閒置或停工</div></div>
    <div class="card kpi"><div class="l">進行中工單</div><div class="v">${open.length}</div><div class="s">今日結案 ${S.orders.filter(o => o.closedAt >= t0).length} 張</div></div>
    <div class="card kpi"><div class="l">今日報工</div><div class="v">${todayRecs.length}</div><div class="s">良品 ${sumBy(todayRecs, 'good')}・不良 ${sumBy(todayRecs, 'ng')}</div></div>
    <div class="card kpi"><div class="l">今日加工時間</div><div class="v">${(runToday / 3600).toFixed(1)}<span class="muted" style="font-size:16px"> 小時</span></div><div class="s">不含準備與暫停</div></div>
    <div class="card kpi"><div class="l">需注意工單</div><div class="v" style="color:${risk.length ? 'var(--bad)' : 'var(--run)'}">${risk.length}</div><div class="s">逾期／可能延遲／今日到期</div></div>
  </div>
  <div class="card" style="margin-top:16px"><h3>機台現況</h3><div class="grid machines">${S.machines.map(machineCard).join('')}</div></div>
  <div class="card" style="margin-top:16px;padding:0;overflow:auto">
    <div style="padding:16px 16px 4px"><h3>工單進度（依交期排序）</h3></div>
    <table><thead><tr><th>工單號</th><th>客戶</th><th>品名</th><th class="right">數量</th><th>交期</th><th>工序進度</th><th>狀態</th></tr></thead>
    <tbody>${sorted.map(o => { const f = orderFlag(o); return `<tr>
      <td><a href="#order/${o.id}" class="mono">${o.id}</a></td><td>${h(o.customer)}</td><td>${h(o.part)} <span class="muted small">${h(o.drawing)}</span></td>
      <td class="right">${o.qty}</td><td>${o.due.slice(5).replace('-', '/')}</td><td>${stepsHtml(o)}</td><td><span class="tag ${f.c}">${f.t}</span></td></tr>`; }).join('')}</tbody></table>
  </div>`;
}
function machineCard(m) {
  const job = S.active[m.id];
  if (!job) {
    const t0 = dayStart(Date.now());
    const last = S.records.filter(r => r.machineId === m.id).reduce((a, r) => Math.max(a, r.end), 0);
    return `<div class="mc"><div class="top"><div><div class="name">${h(m.name)}</div><div class="muted small">${TYPE_NAME[m.type]}</div></div><span class="tag c-idle">閒置</span></div>
      <div class="job muted">${last >= t0 ? `已閒置 ${timerSpan(0, last, 'min')}<br><span class="small">上一筆完成於 ${hm(last)}</span>` : '今日尚未開工'}
      ${loginOf(m.id) ? `<br><span class="small">${ic('user', 'sm')} ${h(work(loginOf(m.id).workerId).name)} 已登入</span>` : ''}</div></div>`;
  }
  const os = job.items.map(it => order(it.orderId)), t = liveTimers(job), warn = jobWarn(job);
  return `<div class="mc ${job.state}"><div class="top"><div><div class="name">${h(m.name)}</div><div class="muted small">${TYPE_NAME[m.type]}</div></div>
      <span class="tag ${MODE_TAG[job.state]}">${MODE_NAME[job.state]}${job.state === 'pause' ? '・' + h(reasonName(t.last.reason)) : ''}</span></div>
    <div class="job"><a href="#order/${os[0].id}" class="mono">${os[0].id}</a> ${h(os[0].part)}・${os[0].qty} 件
      ${os.length > 1 ? `<br><span class="tag c-setup">${ic('layers', 'sm')} 合併 ${os.length} 張</span> <span class="small">${os.slice(1).map(o => `<a href="#order/${o.id}" class="mono">${o.id}</a>`).join('、')}</span>` : ''}<br>
      ${pname(os[0].steps[job.items[0].stepIdx].proc)}・${ic('user', 'sm')} ${h(work(job.workerId).name)}<br>
      <span class="timer">${timerSpan(0, t.last.start, 'hms')}</span> <span class="muted small">本段</span></div>
    <div class="muted small">準備 ${t.setup}｜加工 ${t.run}｜暫停 ${t.pause}</div>
    ${warn ? `<div class="warn"><span class="tag ${warn.c}">${ic('alert', 'sm')} ${warn.t}</span></div>` : ''}</div>`;
}

/* =====================================================================
   異常紀錄
   ===================================================================== */
function pageReview() {
  const pend = pendingReview().sort((a, b) => b.end - a.end);
  const handled = S.records.filter(r => r.audit && r.audit.length).sort((a, b) => b.audit[b.audit.length - 1].at - a.audit[a.audit.length - 1].at).slice(0, 10);
  const live = Object.entries(S.active).filter(([, j]) => jobWarn(j));
  return `<h1>異常紀錄</h1>
  <div class="card row" style="margin-bottom:16px">
    <label class="row">下班時間 <input type="time" id="set-shift" value="${S.settings.shiftEnd}"></label>
    <label class="row">單段超過 <input type="number" id="set-max" min="1" max="24" value="${S.settings.maxSegHours}" style="width:70px"> 小時視為異常</label>
    <span class="muted small">下班時間一到，還在計時的工作會自動改成「暫停－下班」，隔天掃「繼續」就能接著做；下班暫停的時間不算工時。</span>
  </div>
  <div class="card" style="padding:0;overflow:auto"><div style="padding:14px 16px 2px"><h3>${ic('alert')} 進行中的異常（${live.length}）</h3></div>
    <table><thead><tr><th>機台</th><th>工單</th><th>師傅</th><th>狀況</th><th>處理方式</th></tr></thead><tbody>
    ${live.map(([mid, j]) => { const w = jobWarn(j); return `<tr><td>${h(mach(mid).name)}</td><td class="mono small">${j.items.map(it => `<a href="#order/${it.orderId}">${it.orderId}</a>`).join('<br>')}</td>
      <td>${h(work(j.workerId).name)}</td><td><span class="tag ${w.c}">${w.t}</span></td><td class="muted small">請師傅到 ${h(mach(mid).name)} 掃「繼續」或「完成」；完成後產生的紀錄會出現在下方等待確認。</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted" style="text-align:center;padding:18px">沒有進行中的異常</td></tr>'}
    </tbody></table></div>
  <div class="card review" style="margin-top:16px;padding:0;overflow:auto"><div style="padding:14px 16px 2px"><h3>${ic('edit')} 待確認的報工紀錄（${pend.length}）</h3>
    <p class="muted small" style="margin:0 0 8px">時間有誤就直接改分鐘數並寫說明；沒問題就按「確認無誤」。每次修改都會留下紀錄。</p></div>
    <table><thead><tr><th>完成時間</th><th>工單／工序</th><th>機台／師傅</th><th>異常</th><th class="right">準備(分)</th><th class="right">加工(分)</th><th class="right">暫停(分)</th><th class="right">良品</th><th class="right">不良</th><th>說明</th><th></th></tr></thead><tbody>
    ${pend.map(r => { const o = order(r.orderId); return `<tr>
      <td class="small">${md(r.end)} ${hm(r.end)}</td>
      <td><a href="#order/${o.id}" class="mono small">${o.id}</a><div>${h(o.part)}・${pname(r.proc)}</div></td>
      <td>${h(mach(r.machineId).name)}<div class="muted small">${h(work(r.workerId).name)}</div></td>
      <td class="flags">${r.flags.map(f => `<span class="tag c-bad">${FLAG_NAME[f]}</span>`).join('')}${r.offSec ? `<div class="muted small">下班暫停 ${fmtMin(r.offSec)}（不計入）</div>` : ''}</td>
      <td class="right"><input class="num" id="rv-s-${r.id}" value="${Math.round(r.setupSec / 60)}"></td>
      <td class="right"><input class="num" id="rv-r-${r.id}" value="${Math.round(r.runSec / 60)}"></td>
      <td class="right"><input class="num" id="rv-p-${r.id}" value="${Math.round(r.pauseSec / 60)}"></td>
      <td class="right"><input class="num" id="rv-g-${r.id}" value="${r.good}"></td>
      <td class="right"><input class="num" id="rv-n-${r.id}" value="${r.ng}"></td>
      <td><input class="note" id="rv-note-${r.id}" placeholder="例：師傅說實際做到 10:30"></td>
      <td style="white-space:nowrap"><button class="btn sm" data-act="rv-save" data-id="${r.id}">${ic('check')}儲存修正</button> <button class="btn ghost sm" data-act="rv-ok" data-id="${r.id}">確認無誤</button></td></tr>`; }).join('') || '<tr><td colspan="11" class="muted" style="text-align:center;padding:18px">沒有待確認的紀錄</td></tr>'}
    </tbody></table></div>
  <div class="card" style="margin-top:16px;padding:0;overflow:auto"><div style="padding:14px 16px 2px"><h3>最近處理紀錄</h3></div>
    <table><thead><tr><th>處理時間</th><th>工單／工序</th><th>說明</th><th>修改內容</th></tr></thead><tbody>
    ${handled.map(r => { const a = r.audit[r.audit.length - 1], o = order(r.orderId); return `<tr><td class="small">${md(a.at)} ${hm(a.at)}</td><td><a href="#order/${o.id}" class="mono small">${o.id}</a> ${pname(r.proc)}</td>
      <td>${h(a.note)}</td><td class="small">${a.changes.length ? a.changes.map(c => `${c.f}：${c.from} → <b>${c.to}</b>`).join('　') : '<span class="muted">確認無誤，未修改</span>'}</td></tr>`; }).join('') || '<tr><td colspan="4" class="muted" style="text-align:center;padding:18px">尚無處理紀錄</td></tr>'}
    </tbody></table></div>`;
}
function reviewSave(id, onlyConfirm) {
  const r = S.records.find(x => x.id === id);
  if (!r) return;
  const note = $(`#rv-note-${id}`).value.trim();
  const changes = [];
  if (!onlyConfirm) {
    if (!note) { alert('請填寫修改說明（例如：師傅說實際做到幾點）'); $(`#rv-note-${id}`).focus(); return; }
    const fields = [['setupSec', 's', '準備', 60], ['runSec', 'r', '加工', 60], ['pauseSec', 'p', '暫停', 60], ['good', 'g', '良品', 1], ['ng', 'n', '不良', 1]];
    for (const [k, sfx, label, mul] of fields) {
      const v = parseFloat($(`#rv-${sfx}-${id}`).value);
      if (!(v >= 0)) { alert(`${label} 請輸入數字`); return; }
      const nv = Math.round(v * mul), ov = r[k];
      if (Math.round(ov / mul) !== Math.round(v)) { changes.push({ f: label + (mul > 1 ? '(分)' : ''), from: Math.round(ov / mul), to: Math.round(v) }); r[k] = nv; }
    }
  }
  r.reviewed = true;
  r.audit = r.audit || [];
  r.audit.push({ at: Date.now(), note: note || '確認無誤', changes });
  save(); render();
}

/* =====================================================================
   工單管理 / 新增 / 明細 / 列印
   ===================================================================== */
let ORD = { form: false, steps: [] };
function pageOrders() {
  const open = S.orders.filter(o => o.status === 'open').sort((a, b) => a.due.localeCompare(b.due));
  const closed = S.orders.filter(o => o.status === 'closed').sort((a, b) => b.closedAt - a.closedAt).slice(0, 15);
  const row = o => { const f = orderFlag(o); return `<tr>
    <td><a href="#order/${o.id}" class="mono">${o.id}</a>${o.demo ? ` <span class="tag c-setup">示範${o.demo}</span>` : ''}</td><td>${h(o.customer)}</td><td>${h(o.part)}<div class="muted small">${h(o.drawing)}</div></td>
    <td>${h(o.material)} ${o.thick ? o.thick + 't' : ''}</td><td class="right">${o.qty}</td><td>${o.due}</td><td>${stepsHtml(o)}</td>
    <td><span class="tag ${f.c}">${f.t}</span></td>
    <td style="white-space:nowrap"><a class="btn ghost sm" href="#print/${o.id}">${ic('printer')}列印</a> <a class="btn ghost sm" href="#order/${o.id}">明細</a></td></tr>`; };
  const head = `<thead><tr><th>工單號</th><th>客戶</th><th>品名／圖號</th><th>材質</th><th class="right">數量</th><th>交期</th><th>工序</th><th>狀態</th><th></th></tr></thead>`;
  return `<div class="row" style="margin-bottom:14px"><h1 style="margin:0">工單管理</h1><div class="sp"></div>
    <button class="btn ghost" data-act="demo-add">${ic('plus')}加入 3 張示範新工單</button>
    <button class="btn ghost" data-act="demo-clean">${ic('cancel')}乾淨現場＋示範新工單</button>
    ${ORD.form ? '' : `<button class="btn" data-act="f-open">${ic('plus')}新增工單</button>`}</div>
  ${ORD.form ? orderForm() : ''}
  ${demoScript()}
  <div class="card" style="padding:0;overflow:auto"><div style="padding:14px 16px 2px"><h3>進行中（${open.length}）</h3></div><table>${head}<tbody>${open.map(row).join('')}</tbody></table></div>
  <div class="card" style="padding:0;overflow:auto;margin-top:16px"><div style="padding:14px 16px 2px"><h3>最近結案（顯示 15 筆，共 ${S.orders.length - open.length} 筆）</h3></div><table>${head}<tbody>${closed.map(row).join('')}</tbody></table></div>`;
}
/* ---------- 示範工單：從新工單到結案 ---------- */
function genDemo(clean) {
  if (clean) { // 清掉進行中的工單與機台狀態，保留已結案的歷史資料（報表、報價參考用）
    const openIds = new Set(S.orders.filter(o => o.status === 'open').map(o => o.id));
    S.orders = S.orders.filter(o => !openIds.has(o.id));
    S.records = S.records.filter(r => !openIds.has(r.orderId));
    S.active = {}; S.logins = {};
  }
  const now = Date.now(), F = n => FAMILIES.find(f => f.part === n);
  const mk = (f, qty, steps, dueDays, label) => {
    const o = { id: newOrderId(S, now), customer: f.customer, part: f.part, drawing: f.drawing, material: f.material, thick: f.thick, qty,
      due: ymd(now + dueDays * DAY), created: now, status: 'open', demo: label, steps: steps.map(p => ({ proc: p, status: 'pending' })) };
    S.orders.push(o); return o;
  };
  mk(F('鋁擋板'), 20, ['LASER', 'BEND'], 3, 'A');
  mk(F('不鏽鋼蓋板'), 10, ['LASER', 'BEND', 'WELD'], 5, 'B');
  mk(F('電箱側板'), 30, ['LASER', 'BEND', 'PAINT'], 7, 'C');
  Object.assign(ST, { orders: [], qty: null, msg: null, lastScan: null });
  save(); location.hash = '#orders'; render();
}
function stepGuide(o, s, i) {
  const done = s.status === 'done', cur = i === curStepIdx(o), live = activeOf(o.id, i);
  let text;
  if (PROC[s.proc].outsource) {
    text = `<b>${pname(s.proc)}</b>：到 <a href="#order/${o.id}">工單明細</a> 按「送外包」，回來後按「外包回廠」`;
  } else {
    const ms = S.machines.filter(m => m.type === PROC[s.proc].type);
    const m = live ? mach(live.machineId) : (ms.find(x => !S.active[x.id]) || ms[0]);
    const w = work(DEFAULT_WORKER[m.id]) || S.workers[0];
    const lg = loginOf(m.id);
    const badge = lg ? `（${h(work(lg.workerId).name)} 已登入，不用再掃識別證）` : `掃 <b>${h(w.name)}</b> 識別證 → `;
    text = m.noSetup
      ? `<b>${pname(s.proc)}</b>：報工站選「${h(m.name)}」→ ${badge}掃工單（直接開始加工）→ 做完<b>再掃一次工單</b> → Enter`
      : `<b>${pname(s.proc)}</b>：報工站選「${h(m.name)}」→ ${badge}掃工單（開始準備）→ 掃「開始加工」→ 做完<b>再掃一次工單</b> → Enter`;
    if (live) text += ` <span class="tag ${MODE_TAG[live.job.state]}">${MODE_NAME[live.job.state]}</span>`;
    else if (S.active[m.id] && !done) text += ' <span class="tag c-warn">這台機器目前有別的工作，請先完成或用「乾淨現場」</span>';
  }
  return `<li class="${done ? 'done' : cur ? 'cur' : ''}">${done ? ic('check') : ''}${text}</li>`;
}
function demoScript() {
  const lastBatch = Math.max(0, ...S.orders.filter(o => o.demo).map(o => o.created)); // 只顯示最近一次產生的示範工單
  const ds = S.orders.filter(o => o.demo && o.created === lastBatch && o.created > Date.now() - 7 * DAY).sort((a, b) => a.demo.localeCompare(b.demo));
  if (!ds.length) return '';
  const A = ds.find(o => o.demo === 'A'), B = ds.find(o => o.demo === 'B');
  return `<div class="card demo" style="margin-bottom:16px"><div class="row"><h3 style="margin:0">${ic('clipboard')} 示範腳本：從新工單到結案</h3><div class="sp"></div>
    <a class="btn sm" href="#station" target="_blank">${ic('external')}開報工站視窗</a> <a class="btn ghost sm" href="#board" target="_blank">${ic('external')}開看板視窗</a></div>
    <p class="muted small">建議左右兩個視窗：左邊報工站、右邊看板。照著每一站做，看板會即時變化；最後一站完成後工單會自動結案。藍色粗體是目前該做的那一步。</p>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(330px,1fr))">${ds.map(o => {
      const f = orderFlag(o);
      return `<div class="demo-o"><div class="row"><span class="tag c-setup">示範${o.demo}</span><a href="#order/${o.id}" class="mono"><b>${o.id}</b></a><span>${h(o.part)}・${o.qty} 件</span><div class="sp"></div><span class="tag ${f.c}">${f.t}</span></div>
        <ol><li class="${o.created ? 'done' : ''}">${ic('check')}<b>開單</b>：已建立（工序 ${o.steps.map(s => pname(s.proc)).join(' → ')}）　<a href="#print/${o.id}">${ic('printer', 'sm')}列印工單</a></li>
        ${o.steps.map((s, i) => stepGuide(o, s, i)).join('')}
        <li class="${o.status === 'closed' ? 'done' : ''}">${o.status === 'closed' ? ic('check') : ''}<b>結案</b>：最後一站完成後自動結案，到 <a href="#order/${o.id}">工單明細</a> 看每站的準備／加工時間</li></ol></div>`;
    }).join('')}</div>
    ${A && B ? `<p class="small" style="margin:12px 0 0">${ic('layers', 'sm')} <b>套料示範（選做）</b>：在雷射站掃 <span class="mono">${A.id}</span>（開始準備）後，<b>準備中再掃</b> <span class="mono">${B.id}</span> 就會合併；掃「開始加工」，做完再掃任一張工單，Enter 確認數量，工時會依數量分攤。</p>` : ''}
  </div>`;
}

function orderForm() {
  return `<form id="order-form" class="card" style="margin-bottom:16px">
    <h3>新增工單</h3>
    <div class="form">
      <label class="w2">從既有品名帶入（選填）<select id="f-tpl"><option value="">— 自行輸入 —</option>${FAMILIES.map((f, i) => `<option value="${i}">${h(f.part)}（${h(f.drawing)}）</option>`).join('')}</select></label>
      <label>客戶<input name="customer" required></label>
      <label>交期<input name="due" type="date" required value="${ymd(Date.now() + 7 * DAY)}"></label>
      <label>品名<input name="part" required></label>
      <label>圖號<input name="drawing"></label>
      <label>材質<input name="material" placeholder="SPCC / SUS304 …"></label>
      <label>板厚 (mm)<input name="thick" type="number" step="0.1" min="0"></label>
      <label>數量<input name="qty" type="number" min="1" required></label>
    </div>
    <div style="margin-top:14px"><div class="muted" style="font-size:13px;margin-bottom:6px">工序（依順序點選）</div>
      <div class="row">${Object.keys(PROC).map(p => `<button type="button" class="btn ghost sm" data-act="f-add" data-p="${p}">${ic('plus')}${pname(p)}</button>`).join('')}</div>
      <div id="f-steps" class="seq" style="margin-top:8px">${seqHtml()}</div></div>
    <div class="row" style="margin-top:16px"><button type="submit" class="btn">${ic('printer')}建立工單並列印</button><button type="button" class="btn ghost" data-act="f-close">取消</button></div>
  </form>`;
}
function seqHtml() {
  return ORD.steps.length ? ORD.steps.map((p, i) => `${i ? '<span class="muted">→</span>' : ''}<span class="s">${pname(p)}<button type="button" data-act="f-del" data-i="${i}" title="移除">${ic('x')}</button></span>`).join('') : '<span class="muted small">尚未選擇工序</span>';
}
function submitOrder(form) {
  const fd = new FormData(form), v = k => (fd.get(k) || '').toString().trim();
  if (!ORD.steps.length) { alert('請至少選擇一道工序'); return; }
  const now = Date.now();
  const o = {
    id: newOrderId(S, now), customer: v('customer'), part: v('part'), drawing: v('drawing'), material: v('material'),
    thick: parseFloat(v('thick')) || null, qty: parseInt(v('qty'), 10), due: v('due'), created: now, status: 'open',
    steps: ORD.steps.map(p => ({ proc: p, status: 'pending' })),
  };
  S.orders.push(o); save();
  ORD = { form: false, steps: [] };
  location.hash = '#print/' + o.id;
}

function pageOrder(id) {
  const o = order(id);
  if (!o) return `<h1>找不到工單 ${h(id)}</h1>`;
  const f = orderFlag(o), ci = curStepIdx(o);
  let ts = 0, tr = 0, tp = 0;
  const rows = o.steps.map((s, i) => {
    if (PROC[s.proc].outsource) {
      let st = '<span class="muted">未開始</span>';
      if (s.status === 'done') st = '<span class="tag c-gray">已回廠</span>';
      else if (s.status === 'active') st = `<span class="tag c-run">外包中</span> <span class="muted small">送出 ${md(s.sentAt)}</span> <button class="btn sm" data-act="out-back" data-id="${o.id}" data-i="${i}">外包回廠</button>`;
      else if (i === ci) st = `<button class="btn sm" data-act="out-send" data-id="${o.id}" data-i="${i}">送外包</button>`;
      return `<tr><td>${i + 1}</td><td>${pname(s.proc)}</td><td colspan="9">${st}</td></tr>`;
    }
    const rs = stepRecords(o.id, i), a = activeOf(o.id, i);
    let html = '';
    if (rs.length) {
      const S_ = sumBy(rs, 'setupSec'), R_ = sumBy(rs, 'runSec'), P_ = sumBy(rs, 'pauseSec'), G = sumBy(rs, 'good'), N = sumBy(rs, 'ng');
      ts += S_; tr += R_; tp += P_;
      const ms = [...new Set(rs.map(r => mach(r.machineId).name))].join('、'), ws = [...new Set(rs.map(r => work(r.workerId).name))].join('、');
      const reasons = [...new Set(rs.flatMap(r => r.pauses.map(p => reasonName(p.reason))))].join('、');
      html += `<tr><td>${i + 1}</td><td>${pname(s.proc)}${a ? '<div class="muted small">已報部分</div>' : ''}</td><td>${h(ms)}</td><td>${h(ws)}</td>
        <td class="small">${md(rs[0].start)} ${hm(rs[0].start)} ～ ${md(rs[rs.length - 1].end)} ${hm(rs[rs.length - 1].end)}</td><td class="right">${fmtMin(S_)}</td><td class="right">${fmtMin(R_)}</td>
        <td class="right">${P_ ? fmtMin(P_) + `<div class="muted small">${h(reasons)}</div>` : '—'}</td>
        <td class="right">${G}${N ? ` <span style="color:var(--bad)">/ ${N}</span>` : ''}</td><td class="right">${fmtPer(R_ / Math.max(1, G + N))}</td><td>${recTags(rs)}</td></tr>`;
    }
    if (a) {
      const t = liveTimers(a.job), w = jobWarn(a.job);
      html += `<tr style="background:#f3fbf6"><td>${rs.length ? '' : i + 1}</td><td><b>${pname(s.proc)}</b></td><td>${h(mach(a.machineId).name)}</td><td>${h(work(a.job.workerId).name)}</td>
        <td><span class="tag ${MODE_TAG[a.job.state]}">${MODE_NAME[a.job.state]}</span> <span class="small muted">${hm(a.job.start)} 起</span></td>
        <td class="right">${t.setup}</td><td class="right">${t.run}</td><td class="right">${t.pause}</td><td colspan="2" class="muted">進行中</td>
        <td>${a.job.items.length > 1 ? `<span class="tag c-setup">${ic('layers', 'sm')} 合併</span> ` : ''}${w ? `<span class="tag ${w.c}">${ic('alert', 'sm')} 異常</span>` : ''}</td></tr>`;
    }
    if (!html) html = `<tr><td>${i + 1}</td><td>${pname(s.proc)}</td><td colspan="9" class="muted">${i === ci ? '等待開工' : '未開始'}</td></tr>`;
    return html;
  }).join('');
  return `<div class="row" style="margin-bottom:14px"><h1 style="margin:0">工單 <span class="mono">${o.id}</span></h1><span class="tag ${f.c}">${f.t}</span><div class="sp"></div>
    <a class="btn ghost" href="#print/${o.id}">${ic('printer')}列印工單</a> <a class="btn ghost" href="#orders">返回列表</a></div>
  <div class="card"><div class="grid" style="grid-template-columns:repeat(4,1fr)">
    <div><div class="muted small">客戶</div><b>${h(o.customer)}</b></div><div><div class="muted small">品名／圖號</div><b>${h(o.part)}</b> ${h(o.drawing)}</div>
    <div><div class="muted small">材質／板厚</div>${h(o.material)} ${o.thick ? o.thick + ' mm' : ''}</div><div><div class="muted small">數量／交期</div><b>${o.qty} 件</b>／${o.due}</div>
  </div><div style="margin-top:12px">${stepsHtml(o)}</div></div>
  <div class="card" style="margin-top:16px;padding:0;overflow:auto"><table>
    <thead><tr><th>#</th><th>工序</th><th>機台</th><th>師傅</th><th>時間</th><th class="right">準備</th><th class="right">加工</th><th class="right">暫停</th><th class="right">良品／不良</th><th class="right">單件加工</th><th>標記</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr><td colspan="5">合計（已報工）</td><td class="right">${fmtMin(ts)}</td><td class="right">${fmtMin(tr)}</td><td class="right">${fmtMin(tp)}</td><td colspan="3"></td></tr></tfoot>
  </table></div>
  <p class="muted small">準備時間＝看圖、調機、換模；加工時間＝實際加工。「合併」表示和其他工單一起套料加工，工時依數量分攤；「分段」表示有部分完成或交班。</p>`;
}

function pageWorkOrderPrint(id) {
  const o = order(id);
  if (!o) return `<h1>找不到工單 ${h(id)}</h1>`;
  return `<div class="row no-print" style="margin-bottom:14px"><h1 style="margin:0">列印工單</h1><div class="sp"></div>
    <button class="btn" data-act="print">${ic('printer')}列印</button> <a class="btn ghost" href="#order/${o.id}">工單明細</a> <a class="btn ghost" href="#orders">返回列表</a></div>
  <div class="paper">
    <h2>生 產 工 單</h2><div class="sub">示範工廠 ・ 列印時間 ${ymd(Date.now())} ${hm(Date.now())}</div>
    <div class="head">
      <table style="flex:1">
        <tr><th>工單號</th><td class="mono" style="font-weight:700;font-size:16px">${o.id}</td><th>建立日期</th><td>${ymd(o.created)}</td></tr>
        <tr><th>客戶</th><td>${h(o.customer)}</td><th>交期</th><td style="font-weight:700">${o.due}</td></tr>
        <tr><th>品名</th><td>${h(o.part)}</td><th>圖號</th><td>${h(o.drawing)}</td></tr>
        <tr><th>材質</th><td>${h(o.material)}</td><th>板厚</th><td>${o.thick ? o.thick + ' mm' : ''}</td></tr>
        <tr><th>數量</th><td style="font-weight:700;font-size:16px">${o.qty} 件</td><th>工序</th><td>${o.steps.map(s => pname(s.proc)).join(' → ')}</td></tr>
      </table>
      <div class="qrbox"><div class="qr">${qrSvg(o.id)}</div><div class="id">${o.id}</div><div class="small">掃碼報工</div></div>
    </div>
    <table class="proc" style="margin-top:14px">
      <tr><th style="width:40px">站</th><th>工序</th><th>師傅</th><th>開始</th><th>完成</th><th>良品</th><th>不良</th><th>備註</th></tr>
      ${o.steps.map((s, i) => `<tr><td>${i + 1}</td><td>${pname(s.proc)}</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`).join('')}
    </table>
    <div class="small" style="margin-top:8px">※ 以系統掃碼報工為主；上表供試行期紙本並行時手寫使用。工單請跟著料件走。</div>
  </div>`;
}

/* =====================================================================
   條碼卡
   ===================================================================== */
function pageCards() {
  const card = (code, label, k, icon) => `<div class="qcard k-${k}"><div class="qr">${qrSvg(code)}</div><div class="ql">${icon ? ic(icon) : ''}${h(label)}</div><div class="qc">${h(code)}</div></div>`;
  return `<div class="row no-print" style="margin-bottom:14px"><h1 style="margin:0">條碼卡列印</h1><div class="sp"></div><button class="btn" data-act="print">${ic('printer')}列印全部</button></div>
  <p class="muted no-print">師傅識別證可護貝或做成員工卡；動作與暫停原因卡貼在機台旁，掃一下就好，不用碰滑鼠。卡片上的圖示讓師傅不用看字也認得。</p>
  <div class="card"><h3>師傅識別證</h3><div class="cards">${S.workers.map(w => card('EMP:' + w.id, w.name, 'emp', 'user')).join('')}</div></div>
  <div class="card" style="margin-top:16px"><h3>動作</h3><div class="cards">${Object.entries(ACTIONS).map(([k, v]) => card('ACT:' + k, v, 'act', ACTION_ICON[k])).join('')}</div></div>
  <div class="card" style="margin-top:16px"><h3>暫停原因</h3><div class="cards">${S.reasons.filter(r => !r.system).map(r => card('PAUSE:' + r.id, '暫停－' + r.name, 'pause', REASON_ICON[r.id])).join('')}</div></div>
  <div class="card" style="margin-top:16px"><h3>機台（共用電腦時，掃一下切換工作站）</h3><div class="cards">${S.machines.map(m => card('MC:' + m.id, m.name, 'mc')).join('')}</div></div>`;
}

/* =====================================================================
   工時查詢
   ===================================================================== */
let RPT = null;
function pageReports() {
  if (!RPT) RPT = { from: ymd(Date.now() - 6 * DAY), to: ymd(Date.now()), machine: '', worker: '', proc: '' };
  const rs = filteredRecords();
  const ss = sumBy(rs, 'setupSec'), sr = sumBy(rs, 'runSec'), sp = sumBy(rs, 'pauseSec'), good = sumBy(rs, 'good'), ng = sumBy(rs, 'ng');
  const group = (key, nameOf) => {
    const g = {};
    rs.forEach(r => { const k = r[key]; g[k] = g[k] || { n: 0, s: 0, r: 0, p: 0 }; g[k].n++; g[k].s += r.setupSec; g[k].r += r.runSec; g[k].p += r.pauseSec; });
    return `<table><thead><tr><th></th><th class="right">筆數</th><th class="right">準備</th><th class="right">加工</th><th class="right">暫停</th><th style="width:30%">準備／加工比例</th></tr></thead><tbody>${Object.entries(g).map(([k, v]) => `<tr>
      <td>${h(nameOf(k))}</td><td class="right">${v.n}</td><td class="right">${fmtMin(v.s)}</td><td class="right">${fmtMin(v.r)}</td><td class="right">${fmtMin(v.p)}</td>
      <td><div class="bar"><i class="b-setup" style="width:${v.s / (v.s + v.r || 1) * 100}%"></i><i class="b-run" style="width:${v.r / (v.s + v.r || 1) * 100}%"></i></div></td></tr>`).join('')}</tbody></table>`;
  };
  const sel = (id, opts, val) => `<select class="rpt-f" data-k="${id}"><option value="">全部</option>${opts.map(([v, l]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${h(l)}</option>`).join('')}</select>`;
  return `<div class="row" style="margin-bottom:14px"><h1 style="margin:0">工時查詢</h1><div class="sp"></div><button class="btn ghost" data-act="csv">${ic('download')}匯出 Excel（CSV）</button></div>
  <div class="card row" style="margin-bottom:16px">
    <label class="row small">日期 <input type="date" class="rpt-f" data-k="from" value="${RPT.from}"> ～ <input type="date" class="rpt-f" data-k="to" value="${RPT.to}"></label>
    <label class="row small">機台 ${sel('machine', S.machines.map(m => [m.id, m.name]), RPT.machine)}</label>
    <label class="row small">師傅 ${sel('worker', S.workers.map(w => [w.id, w.name]), RPT.worker)}</label>
    <label class="row small">工序 ${sel('proc', Object.keys(TYPE_NAME).map(p => [p, TYPE_NAME[p]]), RPT.proc)}</label>
    <div class="sp"></div><button class="btn ghost sm" data-act="rpt-range" data-d="0">今天</button><button class="btn ghost sm" data-act="rpt-range" data-d="6">近 7 天</button><button class="btn ghost sm" data-act="rpt-range" data-d="29">近 30 天</button><button class="btn ghost sm" data-act="rpt-range" data-d="92">近 3 個月</button>
  </div>
  <div class="grid kpis">
    <div class="card kpi"><div class="l">報工筆數</div><div class="v">${rs.length}</div></div>
    <div class="card kpi"><div class="l">準備時間</div><div class="v">${(ss / 3600).toFixed(1)}<span class="muted" style="font-size:15px"> 時</span></div><div class="s">占 ${Math.round(ss / (ss + sr || 1) * 100)}%</div></div>
    <div class="card kpi"><div class="l">加工時間</div><div class="v">${(sr / 3600).toFixed(1)}<span class="muted" style="font-size:15px"> 時</span></div></div>
    <div class="card kpi"><div class="l">暫停時間</div><div class="v">${(sp / 3600).toFixed(1)}<span class="muted" style="font-size:15px"> 時</span></div><div class="s">不含下班自動暫停</div></div>
    <div class="card kpi"><div class="l">良率</div><div class="v">${good + ng ? (good / (good + ng) * 100).toFixed(1) : '—'}<span class="muted" style="font-size:15px"> %</span></div><div class="s">良品 ${good}・不良 ${ng}</div></div>
  </div>
  <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:16px">
    <div class="card"><h3>依機台</h3>${group('machineId', k => mach(k).name)}</div>
    <div class="card"><h3>依師傅</h3>${group('workerId', k => work(k).name)}</div>
  </div>
  <div class="legend" style="margin-top:8px"><span><i style="background:var(--setup)"></i>準備</span><span><i style="background:var(--run)"></i>加工</span></div>
  <div class="card" style="margin-top:16px;padding:0;overflow:auto"><table>
    <thead><tr><th>完成時間</th><th>工單</th><th>品名</th><th>工序</th><th>機台</th><th>師傅</th><th class="right">準備</th><th class="right">加工</th><th class="right">暫停</th><th class="right">良品／不良</th><th class="right">單件加工</th><th>標記</th></tr></thead>
    <tbody>${rs.slice(0, 300).map(r => { const o = order(r.orderId); return `<tr><td class="small">${md(r.end)} ${hm(r.end)}</td><td><a href="#order/${o.id}" class="mono small">${o.id}</a></td><td>${h(o.part)}</td><td>${pname(r.proc)}</td><td>${h(mach(r.machineId).name)}</td><td>${h(work(r.workerId).name)}</td>
      <td class="right">${fmtMin(r.setupSec)}</td><td class="right">${fmtMin(r.runSec)}</td><td class="right">${r.pauseSec ? fmtMin(r.pauseSec) : '—'}</td><td class="right">${r.good}${r.ng ? ` / <span style="color:var(--bad)">${r.ng}</span>` : ''}</td><td class="right">${fmtPer(r.runSec / Math.max(1, r.good + r.ng))}</td><td>${recTags([r])}</td></tr>`; }).join('') || '<tr><td colspan="12" class="muted" style="text-align:center;padding:24px">這段期間沒有報工紀錄</td></tr>'}</tbody>
  </table></div>`;
}
function filteredRecords() {
  const a = parseYmd(RPT.from), b = parseYmd(RPT.to) + DAY;
  return S.records.filter(r => r.end >= a && r.end < b && (!RPT.machine || r.machineId === RPT.machine) && (!RPT.worker || r.workerId === RPT.worker) && (!RPT.proc || r.proc === RPT.proc))
    .sort((x, y) => y.end - x.end);
}
function exportCsv() {
  const rows = [['完成時間', '工單號', '客戶', '品名', '圖號', '工序', '機台', '師傅', '訂單數量', '準備(分)', '加工(分)', '暫停(分)', '暫停原因', '良品', '不良', '單件加工(分)', '合併報工', '分段', '異常', '已修正']];
  filteredRecords().forEach(r => {
    const o = order(r.orderId);
    rows.push([`${ymd(r.end)} ${hm(r.end)}`, o.id, o.customer, o.part, o.drawing, pname(r.proc), mach(r.machineId).name, work(r.workerId).name, o.qty,
      (r.setupSec / 60).toFixed(1), (r.runSec / 60).toFixed(1), (r.pauseSec / 60).toFixed(1), r.pauses.map(p => reasonName(p.reason)).join('、'), r.good, r.ng,
      (r.runSec / 60 / Math.max(1, r.good + r.ng)).toFixed(2), r.batch ? `是（分攤 ${Math.round((r.share || 1) * 100)}%）` : '', r.partial ? '是' : '',
      (r.flags || []).map(f => FLAG_NAME[f]).join('、'), r.audit && r.audit.length ? '是' : '']);
  });
  const csv = '﻿' + rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `工時紀錄_${RPT.from}_${RPT.to}.csv`; a.click();
}

/* =====================================================================
   報價參考（第二階段預覽）
   ===================================================================== */
let INS = { key: null, qty: 50 };
function pageInsight() {
  const keys = [...new Set(S.orders.map(o => o.part + '|' + o.drawing))];
  if (!INS.key || !keys.includes(INS.key)) INS.key = keys[0];
  const [part, drawing] = INS.key.split('|');
  const os = S.orders.filter(o => o.part === part && o.drawing === drawing);
  const ids = new Set(os.map(o => o.id));
  const recs = S.records.filter(r => ids.has(r.orderId));
  const procs = [...new Set(recs.map(r => r.proc))].sort((a, b) => Object.keys(PROC).indexOf(a) - Object.keys(PROC).indexOf(b));
  const stat = {};
  procs.forEach(p => {
    const rs = recs.filter(r => r.proc === p);
    const batches = {}; // 同一張工單同一工序的分段紀錄合併成一批
    rs.forEach(r => { const b = batches[r.orderId] = batches[r.orderId] || { s: 0, r: 0, q: 0 }; b.s += r.setupSec; b.r += r.runSec; b.q += r.good + r.ng; });
    const bl = Object.values(batches);
    stat[p] = { n: bl.length, setup: sumBy(bl, 's') / bl.length / 60, per: sumBy(bl, 'r') / Math.max(1, sumBy(bl, 'q')) / 60,
      smin: Math.min(...bl.map(b => b.s)) / 60, smax: Math.max(...bl.map(b => b.s)) / 60 };
  });
  const totSetup = sumBy(procs, p => stat[p].setup), totPer = sumBy(procs, p => stat[p].per);
  const est = q => totSetup + totPer * q;
  const q = Math.max(1, INS.qty || 1);
  const cmp = [5, 10, 20, 50, 100, 200];
  const batches = os.filter(o => recs.some(r => r.orderId === o.id)).sort((a, b) => b.created - a.created);
  const per10 = est(10) / 10, per100 = est(100) / 100;
  return `<h1>報價參考 <span class="tag c-setup" style="vertical-align:middle">第二階段預覽</span></h1>
  <p class="muted">第一階段累積的報工資料，到了第二階段就能直接拿來估工時、算報價。以下用示範資料呈現。</p>
  <div class="card row" style="margin-bottom:16px">
    <label class="row">品名 <select id="ins-part">${keys.map(k => `<option value="${h(k)}" ${k === INS.key ? 'selected' : ''}>${h(k.replace('|', '（') + '）')}</option>`).join('')}</select></label>
    <label class="row">報價數量 <input id="ins-qty" type="number" min="1" value="${q}" style="width:100px"> 件</label>
    <span class="muted small">歷史 ${batches.length} 批・${recs.length} 筆報工</span>
  </div>
  ${procs.length ? `
  <div class="callout">同樣是「${h(part)}」，<b>做 10 件</b>每件約 <b>${per10.toFixed(1)} 分</b>，<b>做 100 件</b>每件只要 <b>${per100.toFixed(1)} 分</b>。<br>
  差別在於每批固定約 <b>${Math.round(totSetup)} 分鐘</b>的準備時間（看圖、調機、換模）。小量單如果用大量單的單價報，就會賠錢。</div>
  <div class="grid" style="grid-template-columns:1.1fr 1fr;margin-top:16px">
    <div class="card"><h3>各工序歷史工時（平均）</h3><table>
      <thead><tr><th>工序</th><th class="right">批數</th><th class="right">每批準備</th><th class="right">準備範圍</th><th class="right">單件加工</th><th class="right">${q} 件估計</th></tr></thead>
      <tbody>${procs.map(p => `<tr><td>${pname(p)}</td><td class="right">${stat[p].n}</td><td class="right">${stat[p].setup.toFixed(0)} 分</td><td class="right muted small">${stat[p].smin.toFixed(0)}～${stat[p].smax.toFixed(0)} 分</td><td class="right">${stat[p].per.toFixed(2)} 分</td><td class="right"><b>${fmtMin((stat[p].setup + stat[p].per * q) * 60)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="5">合計（${q} 件，不含外包）</td><td class="right">${fmtMin(est(q) * 60)}</td></tr></tfoot></table>
      <p class="muted small">外包工序（如烤漆）以外包報價另計。</p></div>
    <div class="card"><h3>數量對每件工時的影響</h3><table>
      <thead><tr><th class="right">數量</th><th class="right">總工時</th><th class="right">每件工時</th><th style="width:40%">準備／加工</th></tr></thead>
      <tbody>${cmp.map(n => { const t = est(n), s = totSetup / t * 100; return `<tr ${n === q ? 'style="background:#f3f8fe"' : ''}><td class="right">${n} 件</td><td class="right">${fmtMin(t * 60)}</td><td class="right"><b>${(t / n).toFixed(1)} 分</b></td>
        <td><div class="bar"><i class="b-setup" style="width:${s}%"></i><i class="b-run" style="width:${100 - s}%"></i></div><span class="muted small">準備占 ${Math.round(s)}%</span></td></tr>`; }).join('')}</tbody></table>
      <div class="legend" style="margin-top:8px"><span><i style="background:var(--setup)"></i>準備</span><span><i style="background:var(--run)"></i>加工</span></div></div>
  </div>
  <div class="card" style="margin-top:16px;padding:0;overflow:auto"><div style="padding:14px 16px 2px"><h3>歷史批次</h3></div><table>
    <thead><tr><th>工單</th><th>日期</th><th class="right">數量</th>${procs.map(p => `<th class="right">${pname(p)}<div class="small" style="font-weight:400">準備＋加工</div></th>`).join('')}<th class="right">每件總工時</th></tr></thead>
    <tbody>${batches.map(o => { let tot = 0; const cells = procs.map(p => { const rs = recs.filter(x => x.orderId === o.id && x.proc === p); if (!rs.length) return '<td class="right muted">—</td>'; const s_ = sumBy(rs, 'setupSec'), r_ = sumBy(rs, 'runSec'); tot += s_ + r_; return `<td class="right">${Math.round(s_ / 60)}＋${Math.round(r_ / 60)} 分</td>`; }).join('');
      return `<tr><td><a href="#order/${o.id}" class="mono small">${o.id}</a></td><td>${ymd(o.created)}</td><td class="right">${o.qty}</td>${cells}<td class="right">${fmtPer(tot / o.qty)}</td></tr>`; }).join('')}</tbody></table></div>
  ` : '<div class="card muted">這個品名還沒有報工紀錄。</div>'}`;
}

/* =====================================================================
   首頁
   ===================================================================== */
function pageHome() {
  return `<h1>生產管理系統 Demo</h1>
  <div class="grid" style="grid-template-columns:1.3fr 1fr">
    <div class="card"><h3>建議展示流程（約 8 分鐘）</h3><ol class="home-steps">
      <li><b>準備畫面</b>：電腦開 <a href="#board" target="_blank">生產看板</a>，手機開同一個網址的 <a href="#station">報工站</a>，按「用手機鏡頭掃描」（雲端同步模式）。沒有手機時，也可以在電腦開兩個視窗並排，報工站接條碼槍。</li>
      <li><b>開單</b>：到 <a href="#orders">工單管理</a> 新增一張工單、選工序，印出帶 QR Code 的工單。想直接示範完整流程，可按「<b>乾淨現場＋示範新工單</b>」，畫面會出現逐步的示範腳本。</li>
      <li><b>掃碼報工（簡化流程）</b>：上班先掃一次<b>識別證</b>登入；之後每張工單只要「<b>掃工單</b>（開始準備）→ 掃「開始加工」→ 做完<b>再掃一次工單</b> → Enter」。右邊看板的機台狀態會馬上改變。</li>
      <li><b>套料合併</b>：雷射常一張板切好幾張工單，準備中再掃其他工單就會合併，完成時工時會依數量分攤到各工單。看板上的雷射機就是合併中的例子。</li>
      <li><b>部分完成／交班</b>：做一半先轉下站掃「部分完成」；換人時掃新師傅識別證＋「交班」，工時會分開記在兩位師傅名下。</li>
      <li><b>忘記按結束</b>：下班時間一到，還在計時的工作會自動暫停並送到 <a href="#review">異常紀錄</a>，辦公室可以修正時間，系統會留下修改紀錄。</li>
      <li><b>看結果</b>：打開 <a href="#reports">工時查詢</a> 看準備與加工時間，再看 <a href="#insight">報價參考</a>：資料累積之後，報價就有依據。</li>
    </ol></div>
    <div>
      <div class="card" style="margin-bottom:16px"><h3>手機掃碼</h3>
        <ul style="margin:0;padding-left:20px;line-height:1.9">
          <li>手機開報工站，先在上方選好<b>本工作站</b>（每支手機可以當不同機台）。</li>
          <li>按「用手機鏡頭掃描」，第一次要<b>允許使用相機</b>。</li>
          <li>QR Code 可以掃印出來的工單或條碼卡，也可以直接掃電腦螢幕上的 <a href="#cards">條碼卡列印</a> 頁。</li>
          <li>左側底下的燈號是綠色，代表各裝置的資料正在即時同步。</li>
        </ul></div>
      <div class="card"><h3>條碼槍設定</h3>
        <ul style="margin:0;padding-left:20px;line-height:1.9">
          <li>條碼槍需設定為「USB 鍵盤模式」，掃完<b>自動送出 Enter</b>（多數出廠預設）。</li>
          <li>電腦請切到<b>英文輸入法</b>，避免掃出全形字（系統已自動轉換全形）。</li>
          <li>先到 <a href="#cards">條碼卡列印</a> 印出師傅識別證與動作卡。</li>
          <li>沒有條碼槍時，報工站右側有按鈕可以代替掃描。</li>
        </ul></div>
      <div class="card" style="margin-top:16px"><h3>示範資料</h3>
        <p class="muted" style="margin-top:0">已預先放入約 3 個月的歷史工單，以及今天各機台的現況（套料合併加工中、暫停等料、昨天忘記結束被自動暫停、逾期工單等）。</p>
        <p class="muted">下班時間預設 ${S.settings.shiftEnd}，可在 <a href="#review">異常紀錄</a> 調整。晚上展示時，若看板全部變成「下班自動暫停」，把下班時間調晚再按重置即可。</p>
        <button class="btn danger" data-act="reset">重置示範資料</button></div>
    </div>
  </div>`;
}

/* =====================================================================
   路由 / 事件
   ===================================================================== */
const page = () => (location.hash.slice(1) || 'home').split('/')[0];
function render() {
  if (!S) return; // 雲端資料還沒載入
  const [p, arg] = (location.hash.slice(1) || 'home').split('/');
  if (p !== 'station' && CAM.on) stopCam();
  const views = { home: pageHome, station: pageStation, board: pageBoard, orders: pageOrders, order: () => pageOrder(arg), print: () => pageWorkOrderPrint(arg), cards: pageCards, reports: pageReports, insight: pageInsight, review: pageReview };
  const navKey = { order: 'orders', print: 'orders' }[p] || p;
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + navKey));
  $('#nav-review').textContent = reviewCount() || '';
  $('#app').innerHTML = (views[p] || pageHome)();
  tick();
  focusStation();
}
function tick() {
  const now = Date.now();
  $('#clock').textContent = hm(now) + ':' + pad(new Date(now).getSeconds());
  document.querySelectorAll('.tick').forEach(el => {
    const sec = +el.dataset.base + (el.dataset.since ? (now - +el.dataset.since) / 1000 : 0);
    el.textContent = el.dataset.fmt === 'hms' ? fmtHMS(sec) : fmtMin(sec);
  });
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'sim') { handleScan(el.dataset.code); return; }
  if (act === 'cam') { (CAM.on ? stopCam() : startCam()).then(() => page() === 'station' && render()); return; }
  if (act === 'qty-ok') return finishQty();
  if (act === 'qty-cancel') { ST.qty = null; return info('已返回，計時繼續'); }
  if (act === 'print') return window.print();
  if (act === 'f-open') { ORD = { form: true, steps: [] }; return render(); }
  if (act === 'f-close') { ORD = { form: false, steps: [] }; return render(); }
  if (act === 'f-add') { ORD.steps.push(el.dataset.p); $('#f-steps').innerHTML = seqHtml(); return; }
  if (act === 'f-del') { ORD.steps.splice(+el.dataset.i, 1); $('#f-steps').innerHTML = seqHtml(); return; }
  if (act === 'out-send' || act === 'out-back') {
    const o = order(el.dataset.id), s = o.steps[+el.dataset.i];
    if (act === 'out-send') { s.status = 'active'; s.sentAt = Date.now(); }
    else { s.status = 'done'; s.backAt = Date.now(); if (curStepIdx(o) < 0) { o.status = 'closed'; o.closedAt = Date.now(); } }
    save(); return render();
  }
  if (act === 'demo-add') return genDemo(false);
  if (act === 'demo-clean') {
    if (!confirm('乾淨現場：清掉目前所有「進行中」的工單和機台狀態（已結案的 3 個月歷史會保留），再加入 3 張示範新工單。要繼續嗎？')) return;
    return genDemo(true);
  }
  if (act === 'rv-save') return reviewSave(el.dataset.id, false);
  if (act === 'rv-ok') return reviewSave(el.dataset.id, true);
  if (act === 'csv') return exportCsv();
  if (act === 'rpt-range') { RPT.from = ymd(Date.now() - +el.dataset.d * DAY); RPT.to = ymd(Date.now()); return render(); }
  if (act === 'reset') {
    if (!confirm('重置為示範資料？目前所有工單與報工紀錄會被清除。')) return;
    const keep = S && S.settings ? { ...S.settings } : null;
    localStorage.removeItem(KEY); S = load();
    if (keep) { S.settings = keep; }
    autoOffwork(); autoLogout(); save();
    Object.assign(ST, { orders: [], msg: null, qty: null, lastScan: null }); return render();
  }
});
document.addEventListener('keydown', e => {
  const t = e.target;
  if (t.id === 'scan' && e.key === 'Enter') { e.preventDefault(); const v = t.value; t.value = ''; handleScan(v); return; }
  if (t.classList && t.classList.contains('qty-in') && ST.qty) {
    if (e.key === 'Escape') { ST.qty = null; return info('已返回，計時繼續'); }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const v = normalize(t.value);
    if (v.includes(':')) { t.value = ''; return handleScan(v); } // 數量欄掃到條碼
    const next = $(`#qg-${+t.dataset.i + 1}`); // 合併報工：跳到下一張工單的良品
    if (next) { ST.qty.focus = +t.dataset.i + 1; next.focus(); next.select(); }
    else finishQty();
  }
});
document.addEventListener('focusin', e => {
  if (e.target.classList && e.target.classList.contains('qty-in') && ST.qty) ST.qty.focus = +e.target.dataset.i;
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'st-machine') { localStorage.setItem(STATION_KEY, t.value); ST.orders = []; ST.msg = null; ST.qty = null; ST.lastScan = null; return render(); }
  if (t.classList.contains('rpt-f')) { RPT[t.dataset.k] = t.value; return render(); }
  if (t.id === 'ins-part') { INS.key = t.value; return render(); }
  if (t.id === 'ins-qty') { INS.qty = parseInt(t.value, 10) || 1; return render(); }
  if (t.id === 'set-shift' && t.value) { S.settings.shiftEnd = t.value; save(); return render(); }
  if (t.id === 'set-max') { S.settings.maxSegHours = Math.max(1, parseFloat(t.value) || 4); save(); return render(); }
  if (t.id === 'f-tpl' && t.value !== '') {
    const f = FAMILIES[+t.value], fm = $('#order-form');
    ['customer', 'part', 'drawing', 'material', 'thick'].forEach(k => fm.elements[k].value = f[k]);
    ORD.steps = [...f.steps]; $('#f-steps').innerHTML = seqHtml();
  }
});
document.addEventListener('submit', e => { if (e.target.id === 'order-form') { e.preventDefault(); submitOrder(e.target); } });
window.addEventListener('hashchange', render);
// 其他視窗（報工站 ↔ 看板）改了資料就同步
const typing = () => { const a = document.activeElement; return a && ['INPUT', 'TEXTAREA'].includes(a.tagName) && a.id !== 'scan'; };
window.addEventListener('storage', e => {
  if (e.key !== KEY || !S || SYNC.ref) return; // 雲端模式由 Firebase 負責同步
  S = load();
  remoteRender();
});
setInterval(tick, 1000);
setInterval(() => {
  if (!S) return;
  const changed = autoOffwork() | autoLogout();
  if (typing() || ST.qty) return;
  if (changed || page() === 'board') render();
}, 30000);
// 報工站：焦點永遠回到掃描欄（條碼槍才不會掃到別的地方）
setInterval(() => {
  if (page() !== 'station') return;
  const a = document.activeElement;
  if (a && ['INPUT', 'SELECT', 'TEXTAREA'].includes(a.tagName)) return;
  focusStation();
}, 400);

if (window.FIREBASE_CONFIG) {
  startCloud(window.FIREBASE_CONFIG).catch(e => {
    $('#app').innerHTML = `<div class="card loading err">雲端連線失敗：${h(e.message)}</div>`;
    syncStatus('err', '雲端連線失敗');
  });
} else {
  syncStatus('local', '資料只存在本機瀏覽器');
  S = load();
  autoOffwork(); autoLogout();
  render();
}
