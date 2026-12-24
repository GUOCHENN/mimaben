'use strict';
(() => {
const $ = id => document.getElementById(id);
const DEMO = new URLSearchParams(location.search).has('demo');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;

/* ---------- 小工具 ---------- */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'text') n.textContent = v;
    else if (k === 'on') for (const [e, f] of Object.entries(v)) n.addEventListener(e, f);
    else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
}
function icon(id) {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  u.setAttribute('href', '#i-' + id);
  s.setAttribute('aria-hidden', 'true');
  s.append(u);
  return s;
}
const newId = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
function today() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function play(node, frames, opts) {
  if (calm.matches) return Promise.resolve();
  return node.animate(frames, opts).finished.catch(() => {});
}
// 每一帧调用 fn(0→1)
function tween(ms, fn) {
  if (calm.matches) { fn(1); return () => {}; }
  let id, t0;
  const step = now => {
    t0 = t0 || now;
    const t = Math.min(1, (now - t0) / ms);
    fn(t);
    if (t < 1) id = requestAnimationFrame(step);
  };
  id = requestAnimationFrame(step);
  return () => cancelAnimationFrame(id);
}

/* ---------- 存储：只在这部手机里 ---------- */
const KEY = 'mimaben.iphone';
let items = [];
function clean(x) {
  return {
    id: typeof x.id === 'string' && x.id ? x.id : newId(),
    name: String(x.name || ''), user: String(x.user || ''), pass: String(x.pass || ''), note: String(x.note || ''),
    ink: Number.isInteger(x.ink) ? x.ink % INKS.length : 0,
  };
}
function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  const data = JSON.parse(raw);
  if (!data || !Array.isArray(data.items)) throw new Error('格式不对');
  return data.items.map(clean);
}
// 存不进去时返回 false，界面上的内容保持原样
function save(next) {
  try {
    if (!DEMO) localStorage.setItem(KEY, JSON.stringify({ v: 1, items: next }));
    items = next;
    return true;
  } catch (e) {
    toast('没有存上：手机存储空间可能不够');
    return false;
  }
}
const byName = (a, b) => a.name.localeCompare(b.name, 'zh-CN');
// 新卡片的颜色：挑用得最少的，并且不和左右邻居撞色
function pickInk(list, name) {
  const count = INKS.map((_, i) => list.filter(x => x.ink === i).length);
  const sorted = [...list, { name, ink: -1 }].sort(byName);
  const at = sorted.findIndex(x => x.ink === -1);
  const near = [sorted[at - 1], sorted[at + 1]].filter(Boolean).map(x => x.ink);
  return INKS.map((_, i) => i).sort((a, b) => near.includes(a) - near.includes(b) || count[a] - count[b] || a - b)[0];
}

/* ---------- 提示 ---------- */
let toastTimer, toastRun = 0;
function toast(text) {
  const t = $('toast'), run = ++toastRun;
  t.getAnimations().forEach(a => a.cancel());
  t.textContent = text;
  if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); }
  play(t, [{ transform: 'translateY(-90px) scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,1.2,.35,1)' });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(async () => {
    await play(t, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-90px) scale(.6)', opacity: 0 }], { duration: 260, easing: 'ease-in', fill: 'forwards' });
    if (run !== toastRun) return;      // 收起的途中又来了新提示，就不要动它
    if (t.hidePopover && t.matches(':popover-open')) t.hidePopover();
    t.textContent = '';
    t.getAnimations().forEach(a => a.cancel());
  }, 1700);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
  const a = el('textarea', { style: 'position:fixed;opacity:0', readonly: '' });
  a.value = text;
  (document.querySelector('dialog[open]') || document.body).append(a);
  a.select();
  a.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) {}
  a.remove();
  return ok;
}

/* ---------- 叠起来的卡片 ---------- */
const app = $('app'), scroll = $('scroll'), stack = $('stack'), panel = $('panel');
const nodes = new Map();
const STRIP = 80;                       // 叠着时每张露出来的高度
let openId = null, W = 0, H = 0, headH = 0, topY = 0, vh = 0, shown = [];

function paint(node, spin = 0) {
  const x = node.item;
  Art.draw(node.querySelector('canvas'), { w: W, h: H, ink: INKS[x.ink], layers: [{ spec: Art.spec(x.name), grow: 1 }], spin, sharp: spin ? 2 : 3 });
}
// 只画屏幕附近的卡片，离开后释放内存（iPhone 对画布内存有上限）
const watcher = new IntersectionObserver(list => {
  for (const e of list) {
    const n = e.target, cv = n.querySelector('canvas');
    n.near = e.isIntersecting;
    if (n.near) { if (!cv.width || cv.dataset.k !== n.key) { cv.dataset.k = n.key; paint(n); } }
    else if (!n.hold && n.item.id !== openId) { cv.width = cv.height = 0; cv.dataset.k = ''; }
  }
}, { root: scroll, rootMargin: '260px 0px' });

function makeCard(x) {
  const face = el('button', { class: 'face', type: 'button' }, el('b'), el('span'));
  const n = el('li', { class: 'card' }, el('canvas', { 'aria-hidden': 'true', width: 0, height: 0 }), face);
  face.addEventListener('click', () => { if (n.dragged) return; openId === n.item.id ? closeCard() : openId ? closeCard() : openCard(n.item.id); });
  dragToClose(n, face);
  watcher.observe(n);
  return n;
}
function sync() {
  const word = $('search').value.trim().toLowerCase();
  shown = items.filter(x => !word || [x.name, x.user, x.note].some(v => v.toLowerCase().includes(word))).sort(byName);
  const keep = new Set(shown.map(x => x.id));
  for (const [id, n] of nodes) if (!keep.has(id)) { watcher.unobserve(n); n.remove(); nodes.delete(id); }
  shown.forEach((x, i) => {
    let n = nodes.get(x.id);
    const fresh = !n;
    if (fresh) { n = makeCard(x); nodes.set(x.id, n); }
    n.item = x;
    n.key = x.name + '|' + x.ink + '|' + W;
    const [b, s] = n.querySelectorAll('b,.face span');
    b.textContent = x.name;
    s.textContent = x.user;
    const ink = INKS[x.ink];
    n.style.setProperty('--c', ink.bg);
    n.style.setProperty('--f', ink.fg);
    if (stack.children[i] !== n) stack.insertBefore(n, stack.children[i] || null);
    const cv = n.querySelector('canvas');
    if (n.near && cv.dataset.k !== n.key) { cv.dataset.k = n.key; paint(n); }
    if (fresh) n.style.transform = `translate3d(0,${restY(i)}px,0)`;
  });
  $('empty').hidden = items.length > 0;
  $('none').hidden = !(items.length && !shown.length);
  document.body.classList.toggle('bare', !items.length);
  if (!items.length) paintBlank();
  place();
}
const restY = i => i * STRIP;
function measure() {
  vh = app.clientHeight;
  W = Math.max(260, app.clientWidth - 32);
  H = Math.round(W * .62);
  headH = stack.offsetTop;
  topY = parseFloat(getComputedStyle($('bar')).paddingTop) + 44 + 14;
  root.style.setProperty('--h', H + 'px');
}
// 摆位置：平时一张压一张；点开一张后，它升到顶上，其余收成底边的一小叠
function place(pull = 0) {
  const n = shown.length, st = scroll.scrollTop;
  stack.style.height = n ? (n - 1) * STRIP + H + 110 + 'px' : 0;
  const at = shown.findIndex(x => x.id === openId);
  const rest = n - (at >= 0 ? 1 : 0), pile = Math.min(rest, 4);
  const lip = 12, base = vh - 30 - Math.max(0, pile - 1) * lip;
  let k = 0;
  shown.forEach((x, i) => {
    const node = nodes.get(x.id);
    let y = restY(i), s = 1;
    if (at >= 0) {
      if (i === at) y = st - headH + topY + pull;
      else {
        const slot = clamp(k - (rest - pile), 0, pile - 1);
        y = st - headH + base + slot * lip - pull * .12;
        s = 1 - (pile - 1 - slot) * .025;
        k++;
      }
    }
    node.classList.toggle('on', i === at);
    node.style.transitionDelay = at >= 0 || node.wasPiled ? Math.min(90, Math.abs(i - (at >= 0 ? at : i)) * 12) + 'ms' : '0ms';
    node.style.transform = `translate3d(0,${y}px,0) scale(${s})`;
    node.style.transformOrigin = '50% 0';
    node.wasPiled = at >= 0 && i !== at;
    node.classList.toggle('under', node.wasPiled && k <= rest - pile);
    node.querySelector('.face').setAttribute('aria-expanded', i === at);
    node.querySelector('.face').tabIndex = at >= 0 && i !== at ? -1 : 0;
  });
  panel.style.top = topY + H + 14 + 'px';
  panel.style.bottom = (pile ? 30 + (pile - 1) * lip + 12 : 16) + 'px';
}
// 花纹转过一个花瓣的角度，头尾和静止时完全重合
function swirl(node) {
  if (node.stop) node.stop();
  node.stop = tween(1300, t => paint(node, t < 1 ? ease(t) : 0));
}
function openCard(id) {
  $('search').blur();
  openId = id;
  fillPanel();
  document.body.classList.add('open');
  place();
  swirl(nodes.get(id));
}
function closeCard() {
  if (!openId) return;
  openId = null;
  document.body.classList.remove('open');
  place();
}
// 按住抽出来的卡片往下拖，松手收回去；拖的时候花纹跟着转
function dragToClose(node, face) {
  let y0 = 0, dy = 0, t0 = 0, active = false;
  face.addEventListener('pointerdown', e => {
    node.dragged = false;
    if (openId !== node.item.id || !e.isPrimary) return;
    active = true; y0 = e.clientY; dy = 0; t0 = e.timeStamp;
    face.setPointerCapture(e.pointerId);
  });
  face.addEventListener('pointermove', e => {
    if (!active) return;
    dy = e.clientY - y0;
    if (!node.dragged && Math.abs(dy) < 6) return;
    if (!node.dragged) { node.dragged = true; if (node.stop) node.stop(); stack.classList.add('still'); }
    const pull = dy > 0 ? dy : dy * .2;
    place(pull);
    panel.style.transform = `translateY(${pull}px)`;
    panel.style.transition = 'none';
    if (!calm.matches) paint(node, dy / 260);
  });
  const end = e => {
    if (!active) return;
    active = false;
    if (!node.dragged) return;
    stack.classList.remove('still');
    void node.offsetHeight;
    panel.style.transform = panel.style.transition = '';
    const fast = dy / Math.max(1, e.timeStamp - t0) > .6;
    const from = dy / 260, to = Math.round(from);
    if (node.stop) node.stop();
    node.stop = tween(500, t => paint(node, t < 1 ? from + (to - from) * ease(t) : 0));
    if (dy > 90 || (fast && dy > 24)) closeCard(); else place();
    setTimeout(() => { node.dragged = false; }, 0);
  };
  face.addEventListener('pointerup', end);
  face.addEventListener('pointercancel', end);
}

/* 抽出来后显示的内容：整行点一下就拷贝 */
function field(label, value, kind) {
  const em = el('em', kind ? { class: kind } : {});
  if (kind === 'big') {
    // 数字和符号用不同颜色，0 和 O、1 和 l 不会看错
    for (const part of value.match(/[0-9]+|[A-Za-z\u4e00-\u9fff]+|[^0-9A-Za-z\u4e00-\u9fff]+/g) || []) {
      em.append(/^[0-9]/.test(part) ? el('i', { class: 'n', text: part }) : /^[A-Za-z\u4e00-\u9fff]/.test(part) ? part : el('i', { class: 's', text: part }));
    }
  } else em.textContent = value;
  const row = el('button', { class: 'field', type: 'button', 'aria-label': `拷贝${label}：${value}` }, el('small', { text: label }), em, icon('copy'));
  let timer;
  row.addEventListener('click', async () => {
    const ok = await copy(value);
    toast(ok ? `已拷贝${label}` : '没有拷贝成功，请再点一次');
    if (!ok) return;
    row.classList.add('ok');
    row.querySelector('use').setAttribute('href', '#i-done');
    clearTimeout(timer);
    timer = setTimeout(() => { row.classList.remove('ok'); row.querySelector('use').setAttribute('href', '#i-copy'); }, 1700);
  });
  return row;
}
function fillPanel() {
  const x = items.find(i => i.id === openId);
  panel.replaceChildren(...[
    x.user && field('账号', x.user),
    x.pass && field('密码', x.pass, 'big'),
    x.note && field('备注', x.note),
  ].filter(Boolean));
  if (!panel.children.length) panel.append(el('p', { text: '这条只有名称。点「编辑」补上账号和密码。', style: 'padding:8px 4px;color:var(--sub)' }));
  panel.scrollTop = 0;
}

/* ---------- 从下面升上来的面板 ---------- */
function openSheet(d) {
  d.classList.remove('going');
  d.showModal();
  if (d.classList.contains('full')) document.body.classList.add('deep');
  play(d, [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2,.9,.25,1)' });
}
async function closeSheet(d, from = 0) {
  if (!d.open || d.classList.contains('going')) return;
  d.classList.add('going');
  document.body.classList.remove('deep');
  if (document.activeElement) document.activeElement.blur();
  await play(d, [{ transform: `translateY(${from}px)` }, { transform: 'translateY(100%)' }], { duration: 280, easing: 'cubic-bezier(.4,0,.7,1)', fill: 'forwards' });
  d.close();
  d.getAnimations().forEach(a => a.cancel());
  d.style.transform = '';
  d.classList.remove('going');
}
for (const d of document.querySelectorAll('.sheet')) {
  const leave = from => { d.answer = false; closeSheet(d, from); };
  d.addEventListener('cancel', e => { e.preventDefault(); leave(); });
  let down = false;
  d.addEventListener('pointerdown', e => { down = e.target === d && e.clientY < d.getBoundingClientRect().top; });
  d.addEventListener('click', e => {
    if ((down && e.target === d) || e.target.closest('[data-close]')) leave();
  });
  for (const h of d.querySelectorAll('.grab,header')) {
    let y0 = null, dy = 0, t0 = 0;
    h.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; y0 = e.clientY; dy = 0; t0 = e.timeStamp; h.setPointerCapture(e.pointerId); });
    h.addEventListener('pointermove', e => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); d.style.transform = `translateY(${dy}px)`; });
    const end = e => {
      if (y0 === null) return;
      y0 = null;
      if (dy > 110 || (dy > 24 && dy / Math.max(1, e.timeStamp - t0) > .6)) leave(dy);
      else { d.style.transform = ''; play(d, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,1.1,.3,1)' }); }
    };
    h.addEventListener('pointerup', end);
    h.addEventListener('pointercancel', end);
  }
}
// now：要在手指点下的那一刻执行的事（iPhone 只允许这时弹出分享面板）
function ask({ title, text = '', yes, no = '取消', kill = false, now = null }) {
  const d = $('ask');
  $('askTitle').textContent = title;
  $('askText').textContent = text;
  $('askYes').textContent = yes;
  $('askYes').classList.toggle('kill', kill);
  $('askNo').textContent = no;
  $('askNo').hidden = !no;
  d.answer = false;
  d.now = now;
  openSheet(d);
  return new Promise(done => d.addEventListener('close', () => done(d.answer === true), { once: true }));
}
$('askYes').addEventListener('click', () => {
  const d = $('ask');
  d.answer = true;
  if (d.now) d.now();
  closeSheet(d);
});
$('askNo').addEventListener('click', () => closeSheet($('ask')));

/* ---------- 添加 / 编辑 ---------- */
const pv = document.querySelector('.preview'), pvCanvas = pv.querySelector('canvas');
let editId = null, editInk = 0, petals = [], stopPetals = () => {};
// 一边打名称，花纹一边重新长：旧花淡出，新花绽开
function bloom(name) {
  const sp = Art.spec(name), last = petals[petals.length - 1];
  if (last && last.spec.name === sp.name) return;
  petals = [...petals.slice(-1).map(p => ({ ...p, from: p.alpha })), { spec: sp, grow: 0, alpha: 1 }];
  const size = { w: pv.clientWidth, h: pv.clientHeight };
  stopPetals();
  stopPetals = tween(620, t => {
    const e = 1 - Math.pow(1 - t, 3);
    if (petals.length > 1) petals[0].alpha = petals[0].from * (1 - Math.min(1, t * 2));
    petals[petals.length - 1].grow = e;
    Art.draw(pvCanvas, { ...size, ink: INKS[editInk], layers: petals.filter(p => p.alpha > 0), spin: (1 - e) * .5 });
  });
}
function preview() {
  const name = $('fName').value.trim();
  pv.querySelector('b').textContent = name || '名称';
  pv.querySelector('span').textContent = $('fUser').value.trim();
  bloom(name);
}
function grow() {
  const t = $('fNote');
  t.style.height = 'auto';
  t.style.height = t.scrollHeight + 'px';
}
function openEdit(x) {
  editId = x ? x.id : null;
  editInk = x ? x.ink : pickInk(items, '');
  $('editTitle').textContent = x ? '编辑' : '新记录';
  $('fName').value = x ? x.name : '';
  $('fUser').value = x ? x.user : '';
  $('fPass').value = x ? x.pass : '';
  $('fNote').value = x ? x.note : '';
  $('editErr').textContent = '';
  $('delBtn').hidden = !x;
  pv.style.color = INKS[editInk].fg;
  petals = [];
  openSheet($('edit'));
  $('edit').querySelector('.body').scrollTop = 0;
  preview();
  grow();
  if (!x) $('fName').focus();
}
$('fName').addEventListener('input', () => { $('editErr').textContent = ''; preview(); });
$('fUser').addEventListener('input', preview);
$('fNote').addEventListener('input', grow);
// 键盘上的“下一项”
[['fName', 'fUser'], ['fUser', 'fPass'], ['fPass', 'fNote']].forEach(([a, b]) => $(a).addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $(b).focus(); }
}));
$('editForm').addEventListener('submit', async e => {
  e.preventDefault();
  const x = { name: $('fName').value.trim(), user: $('fUser').value.trim(), pass: $('fPass').value.trim(), note: $('fNote').value.trim() };
  if (!x.name) { $('editErr').textContent = '写一个名称，比如「微信」。'; $('fName').focus(); return; }
  const isNew = !editId, id = editId || newId();
  const ok = save(isNew ? [...items, { id, ink: pickInk(items, x.name), ...x }] : items.map(i => i.id === id ? { ...i, ...x } : i));
  if (!ok) return;
  if (isNew) $('search').value = '';
  await closeSheet($('edit'));
  sync();
  const node = nodes.get(id);
  if (openId === id) { fillPanel(); swirl(node); return; }
  if (node) {
    // 新卡片插进来，花纹转一圈
    const i = shown.findIndex(s => s.id === id);
    scroll.scrollTo({ top: Math.max(0, headH + restY(i) - vh * .35), behavior: calm.matches ? 'auto' : 'smooth' });
    play(node, [{ transform: `translate3d(0,${restY(i) + vh * .7}px,0)` }, { transform: `translate3d(0,${restY(i)}px,0)` }], { duration: 700, easing: getComputedStyle(root).getPropertyValue('--spring') });
    swirl(node);
  }
});

/* 删除：卡片从顶上开始被裁成纸条落下去 */
async function shred(node) {
  if (calm.matches) return;
  const r = node.getBoundingClientRect(), src = node.querySelector('canvas'), k = src.width / W;
  const whole = el('canvas', { width: src.width, height: src.height });
  const ctx = whole.getContext('2d'), ink = INKS[node.item.ink];
  ctx.drawImage(src, 0, 0);
  ctx.scale(k, k);
  ctx.fillStyle = ink.fg;
  ctx.textBaseline = 'top';
  ctx.font = `700 21px ${getComputedStyle(root).getPropertyValue('--font')}`;
  ctx.fillText(node.item.name, 18, 18, W * .78);
  const box = el('div', { class: 'shreds', style: `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px` });
  const n = 18, sw = whole.width / n, runs = [];
  for (let i = 0; i < n; i++) {
    const c = el('canvas', { width: Math.ceil(sw), height: whole.height, style: `left:${i * 100 / n}%;width:${100 / n + .2}%` });
    c.getContext('2d').drawImage(whole, -i * sw, 0);
    box.append(c);
    const far = r.height * (1.3 + Math.random() * 1.2), lean = (Math.random() - .5) * 34;
    runs.push([c, far, lean, i * 14 + Math.random() * 90]);
  }
  document.body.append(box);
  node.style.visibility = 'hidden';
  await Promise.all(runs.map(([c, far, lean, delay]) => play(c, [
    { transform: 'none', opacity: 1 },
    { transform: `translateY(${far * .16}px) rotate(${lean * .1}deg)`, opacity: 1, offset: .3 },
    { transform: `translateY(${far}px) rotate(${lean}deg)`, opacity: 0 },
  ], { duration: 760, delay, easing: 'cubic-bezier(.45,0,.8,.6)', fill: 'forwards' })));
  box.remove();
}
$('delBtn').addEventListener('click', async () => {
  const x = items.find(i => i.id === editId);
  if (!x || !await ask({ title: `删除「${x.name}」？`, text: '删掉以后找不回来。', yes: '删除', kill: true })) return;
  const next = items.filter(i => i.id !== x.id);
  await closeSheet($('edit'));
  if (!save(next)) return;
  panel.replaceChildren();
  await shred(nodes.get(x.id));
  openId = null;
  document.body.classList.remove('open');
  sync();
});

/* ---------- 导入 / 备份：都用苹果「密码」认得的 CSV ---------- */
function parseCsv(text) {
  const rows = [];
  let row = [], f = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c !== '"') f += c;
      else if (text[i + 1] === '"') { f += '"'; i++; }
      else q = false;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim()));
}
const COLS = {
  name: ['title', 'name', '名称'], url: ['url', 'website', 'login_uri', '网址'],
  user: ['username', 'login_username', 'user', '账号', '用户名'], pass: ['password', 'login_password', '密码'],
  note: ['notes', 'note', 'extra', '备注'],
};
function fromCsv(text) {
  const rows = parseCsv(text);
  const head = (rows[0] || []).map(h => h.trim().toLowerCase());
  const at = Object.fromEntries(Object.entries(COLS).map(([k, names]) => [k, head.findIndex(h => names.includes(h))]));
  if (at.pass < 0 || (at.name < 0 && at.url < 0)) return null;
  return rows.slice(1).map(r => {
    const get = k => at[k] < 0 ? '' : (r[at[k]] || '').trim();
    const site = get('url').replace(/^https?:\/\/(www\.)?/i, '').split('/')[0];
    return { name: get('name') || site || get('user') || '未命名', user: get('user'), pass: get('pass'), note: get('note') };
  });
}
const cell = v => /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
const toCsv = list => [['Title', 'URL', 'Username', 'Password', 'Notes', 'OTPAuth'], ...list.map(x => [x.name, '', x.user, x.pass, x.note, ''])]
  .map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';

async function importFile(file) {
  const found = fromCsv(await file.text());
  if (!found) {
    await ask({ title: '这个文件导不进来', text: '请选安卓版「导出」得到的那个 .csv 文件，文件名是「密码本-苹果密码-日期.csv」。', yes: '知道了', no: '' });
    return;
  }
  const same = x => [x.name, x.user, x.pass].join('\n');
  const have = new Set(items.map(same));
  const fresh = found.filter(x => !have.has(same(x)) && have.add(same(x)));
  if (!fresh.length) { toast('这些记录都已经有了'); return; }
  const dup = found.length - fresh.length;
  if (!await ask({ title: `导入 ${fresh.length} 条记录？`, text: dup ? `另外 ${dup} 条已经有了，会跳过。` : '', yes: '导入' })) return;
  let next = [...items];
  for (const x of fresh.sort(byName)) next = [...next, { id: newId(), ink: pickInk(next, x.name), ...x }];
  if (!save(next)) return;
  scroll.scrollTop = 0;
  sync();
  deal();
  toast(`导入了 ${fresh.length} 条`);
}
$('file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); });
const chooseFile = () => $('file').click();

async function backup() {
  const name = `密码本-备份-${today()}.csv`;
  const file = new File([toCsv([...items].sort(byName))], name, { type: 'text/csv' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('没有备份成功，请再试一次'); }
    return;
  }
  const a = el('a', { href: URL.createObjectURL(file), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- 按钮 ---------- */
$('addBtn').addEventListener('click', () => openEdit(null));
$('emptyAdd').addEventListener('click', () => openEdit(null));
$('emptyImport').addEventListener('click', chooseFile);
$('closeBtn').addEventListener('click', closeCard);
$('editBtn').addEventListener('click', () => openEdit(items.find(x => x.id === openId)));
$('moreBtn').addEventListener('click', () => { $('backupRow').hidden = !items.length; openSheet($('more')); });
$('importRow').addEventListener('click', () => { chooseFile(); closeSheet($('more')); });
$('backupRow').addEventListener('click', async () => {
  await closeSheet($('more'));
  ask({ title: '备份全部记录', text: '会生成一个 .csv 文件，里面的密码没有加密，请存到只有你能打开的地方。以后可以用「导入文件」恢复，也能导进苹果自带的「密码」。', yes: '生成备份文件', now: backup });
});
$('search').addEventListener('input', () => { scroll.scrollTop = 0; sync(); });
$('search').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && openId && !document.querySelector('dialog[open]')) closeCard(); });

// 键盘升起来时，搜索框跟着抬到键盘上面
if (window.visualViewport) {
  const lift = () => {
    const gap = innerHeight - visualViewport.height - visualViewport.offsetTop;
    $('dock').style.transform = gap > 80 && document.activeElement === $('search') ? `translateY(${-gap + 10}px)` : '';
  };
  visualViewport.addEventListener('resize', lift);
  visualViewport.addEventListener('scroll', lift);
  $('search').addEventListener('blur', () => { $('dock').style.transform = ''; scrollTo(0, 0); });
}
let sizing;
addEventListener('resize', () => {
  clearTimeout(sizing);
  sizing = setTimeout(() => {
    if ($('app').hidden) { if (!$('install').hidden) paintPoster($('install')); return; }
    const w = W;
    measure();
    if (w === W) { place(); return; }
    stack.classList.add('still');
    sync();
    void stack.offsetHeight;
    stack.classList.remove('still');
  }, 120);
});

/* ---------- 几张大图 ---------- */
function paintBlank() {
  const cv = document.querySelector('.blank canvas'), box = cv.parentNode, sp = Art.spec('密码本');
  tween(1600, t => Art.draw(cv, { w: box.clientWidth, h: box.clientHeight, ink: INKS[0], layers: [{ spec: sp, grow: 1 - Math.pow(1 - t, 3) }], spin: (1 - ease(t)) * .8 }));
}
function paintPoster(box) {
  const cv = box.querySelector('canvas'), w = box.clientWidth, h = Math.min(box.clientHeight, Math.max(box.clientHeight * .62, 420)), sp = Art.spec('密码本');
  cv.style.height = h + 'px';
  tween(1800, t => Art.draw(cv, { w, h, ink: INKS[0], poster: true, layers: [{ spec: sp, grow: 1 - Math.pow(1 - t, 3) }], spin: (1 - ease(t)) * .8 }));
}
// 打开时卡片一张张发到位
function deal() {
  const spring = getComputedStyle(root).getPropertyValue('--spring');
  const first = shown.slice(0, Math.min(12, Math.ceil(vh / STRIP) + 1)).map(x => nodes.get(x.id));
  // 花纹先画好再发，不然卡片到位时还是空白的
  for (const n of first) {
    const cv = n.querySelector('canvas');
    n.hold = true;
    if (!cv.width || cv.dataset.k !== n.key) { cv.dataset.k = n.key; paint(n); }
  }
  setTimeout(() => first.forEach(n => { n.hold = false; }), 1500);
  first.forEach((n, i) => play(n, [
    { transform: `translate3d(0,${restY(i) + vh * .8}px,0)` }, { transform: `translate3d(0,${restY(i)}px,0)` },
  ], { duration: 720, delay: i * 38, easing: spring, fill: 'backwards' }));
}

/* ---------- 安装页 ---------- */
function step(name, text) { return el('li', {}, icon(name), el('span', { text })); }
function showInstall() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const inChat = /MicroMessenger|QQ\/|Weibo|FBAN|Instagram/i.test(ua);
  const safari = ios && !inChat && !/CriOS|FxiOS|EdgiOS/.test(ua);
  $('install').hidden = false;
  document.body.style.background = INKS[0].bg;
  $('themeColor').content = INKS[0].bg;
  if (safari) {
    $('installLead').textContent = '把它放到主屏幕上，就能像普通 App 一样打开，没有网也能用。';
    $('steps').append(
      step('share', '点 Safari 的「共享」。看不到的话，先点右下角的「⋯」。'),
      step('home', '往下找到「添加到主屏幕」，点它。'),
      step('done', '让「作为网页 App 打开」开着，点「添加」。'));
  } else if (ios) {
    $('installLead').textContent = '这个窗口里装不了，要用 Safari 打开。';
    $('steps').append(
      step('more', '点右上角的「⋯」，选「在 Safari 中打开」或「在浏览器中打开」。'),
      step('home', '到了 Safari 里，再按提示添加到主屏幕。'));
  } else {
    $('installLead').textContent = '这是给 iPhone 用的。请用 iPhone 的 Safari 打开这个网址，再添加到主屏幕。';
  }
  paintPoster($('install'));
}

/* ---------- 启动 ---------- */
const SAMPLE = [
  ['微信', '138 0000 0555', 'moon-Lake-2841', '绑定旧手机号'], ['支付宝', '138 0000 0555', 'Pa9!river#07', ''],
  ['Gmail', 'demo@example.com', 'k7T-vQ2m-x0Lp', '找回邮箱是 QQ 邮箱'], ['招商银行', '6225 示例卡号', '482913', '登录密码，不是取款密码'],
  ['淘宝', 'demo_shop', 'tea&Cup_55', ''], ['家里 Wi-Fi', 'Home-5G', 'welcome2home', ''],
  ['Netflix', 'demo@example.com', 'Popcorn!19', '第二个头像是我的'], ['Apple 账户', 'demo@icloud.example', 'Orchard-3-Gate', ''],
  ['小红书', '138 0000 0555', 'red.Note.77', ''], ['12306', 'demo_rail', 'G1024north', ''],
];
async function start() {
  // Safari 里打开和从主屏幕打开，数据是分开存的；所以没装好之前不让记东西，免得记到别处去
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (!installed && !DEMO) { showInstall(); return; }
  if (DEMO) {
    $('demoNote').hidden = false;
    for (const [name, user, pass, note] of SAMPLE) items.push({ id: newId(), ink: pickInk(items, name), name, user, pass, note });
  } else {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    try { items = load(); }
    catch (e) {
      // 读不出来时绝不覆盖原来的数据
      $('app').hidden = false;
      document.body.classList.add('bare');
      await ask({ title: '记录读不出来', text: '数据没有被删除。可以点「拷贝原始数据」保存下来，再找人帮忙恢复。', yes: '拷贝原始数据', no: '', now: () => copy(localStorage.getItem(KEY) || '') });
      return;
    }
  }
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const tint = () => { $('themeColor').content = dark.matches ? '#000000' : '#ffffff'; };
  dark.addEventListener('change', tint);
  tint();
  $('app').hidden = false;
  measure();
  stack.classList.add('still');
  sync();
  void stack.offsetHeight;
  stack.classList.remove('still');
  deal();
}
start();

// 装好以后，没有网也能打开
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
})();
