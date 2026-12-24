'use strict';
// 防伪花纹：和钞票、护照上的扭索纹同一种画法——很多条闭合曲线错开相位，编成一圈一圈的花。
// 花纹只由名称算出来，和密码无关，看花纹猜不出任何内容。

// 每种油墨：底色、亮线、暗线、字色
const INKS = [
  { bg: '#D93A25', a: '#FFD0C2', b: '#6E0D12', fg: '#FFFFFF' }, // 朱红
  { bg: '#1B49C9', a: '#BFD3FF', b: '#050F4A', fg: '#FFFFFF' }, // 钴蓝
  { bg: '#F6BE1E', a: '#FFF3C4', b: '#A64B00', fg: '#3B2200' }, // 铬黄
  { bg: '#0C6B52', a: '#A8EBCF', b: '#012A21', fg: '#FFFFFF' }, // 松绿
  { bg: '#F59AB5', a: '#FFE8EF', b: '#A3174F', fg: '#4A0622' }, // 蔷薇
  { bg: '#58BFE6', a: '#E6F8FF', b: '#0A4E86', fg: '#04283F' }, // 天青
  { bg: '#7B3A22', a: '#F7C4A2', b: '#2A0D04', fg: '#FFFFFF' }, // 栗褐
  { bg: '#F07F23', a: '#FFE3C6', b: '#7E2C00', fg: '#3A1400' }, // 橙
  { bg: '#5B2C83', a: '#E3C4FF', b: '#1E0533', fg: '#FFFFFF' }, // 茄紫
  { bg: '#D5D8DC', a: '#FFFFFF', b: '#4C5560', fg: '#1B1F24' }, // 银
];

const Art = (() => {
  const TAU = Math.PI * 2;

  function seeded(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return () => {
      h = (h + 0x6D2B79F5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 波数都是花瓣数的整数倍，所以转过一个花瓣的角度后图案和原来重合，动画可以无缝首尾相接
  function spec(name) {
    const rnd = seeded(name || '密码本');
    const pick = list => list[Math.floor(rnd() * list.length)];
    const p = pick([5, 6, 7, 8, 9, 10, 12]);
    return {
      name: name || '密码本',
      p,
      tilt: rnd() * TAU,
      bands: [
        { r: .82, a: .15, q: p * pick([2, 3]), k: 20, e: .05 + rnd() * .09, s: rnd() * TAU, c: 'a', dir: 1 },
        { r: .52, a: .15, q: p * pick([1, 2, 3]), k: 16, e: .05 + rnd() * .15, s: rnd() * TAU, c: 'b', dir: -1 },
        { r: .24, a: .17, q: p * pick([1, 2]), k: 14, e: .04 + rnd() * .2, s: rnd() * TAU, c: 'a', dir: 1 },
      ],
      wave: { f: 1 + rnd() * 1.6, g: 2.4 + rnd() * 2.2, ph: rnd() * TAU, amp: .05 + rnd() * .05 },
    };
  }

  function rosette(ctx, sp, ink, cx, cy, R, grow, spin, alpha) {
    for (const b of sp.bands) {
      const steps = Math.min(420, Math.max(220, b.q * 14));
      const turn = sp.tilt + b.dir * spin * TAU / sp.p;
      const flow = spin * TAU / b.k * 2;
      ctx.beginPath();
      for (let k = 0; k < b.k; k++) {
        const ph = TAU * k / b.k + flow;
        for (let i = 0; i <= steps; i++) {
          const th = TAU * i / steps;
          const lobe = Math.cos(sp.p * th);
          const rad = R * (b.r * (1 + b.e * lobe) * (.35 + .65 * grow)
            + b.a * grow * (1 + .5 * Math.cos(sp.p * th + b.s)) * Math.sin(b.q * th + ph));
          const x = cx + rad * Math.cos(th + turn), y = cy + rad * Math.sin(th + turn);
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
      }
      ctx.strokeStyle = ink[b.c];
      ctx.globalAlpha = (b.c === 'a' ? .78 : .62) * alpha * Math.min(1, grow * 1.6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const rgba = (hex, o) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${o})`;

  // layers：同时画几朵花（换名称时旧花淡出、新花长出来）
  function draw(cv, o) {
    const { w, h, ink, layers, spin = 0, poster = false, sharp = 3 } = o;
    const dpr = Math.min(window.devicePixelRatio || 1, sharp);   // 转动时画得粗一点，更顺
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = ink.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = poster ? .8 : .6;
    ctx.lineJoin = 'round';

    const sp0 = layers[layers.length - 1].spec;
    // 铺底的细波纹
    const { f, g, ph: wp, amp } = sp0.wave;
    const rows = poster ? 60 : 30;
    ctx.beginPath();
    for (let r = -2; r < rows + 2; r++) {
      for (let x = 0; x <= w; x += 5) {
        const u = x / w * TAU;
        const y = h * r / rows + h * amp * (Math.sin(u * f + wp + r * .16) + .5 * Math.sin(u * g - r * .1));
        if (x) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
    }
    ctx.strokeStyle = ink.a;
    ctx.globalAlpha = .2;
    ctx.stroke();
    ctx.globalAlpha = 1;

    const cx = poster ? w * .5 : w * .77, cy = poster ? h * .5 : h * .62;
    const R = poster ? Math.max(w * .62, h * .5) : h * .9;
    for (const l of layers) rosette(ctx, l.spec, ink, cx, cy, R, l.grow, spin, l.alpha === undefined ? 1 : l.alpha);

    if (poster) return;
    // 左边留给文字：花纹在这里淡出
    const fade = ctx.createLinearGradient(0, 0, w * .62, 0);
    fade.addColorStop(0, rgba(ink.bg, .96));
    fade.addColorStop(.45, rgba(ink.bg, .8));
    fade.addColorStop(1, rgba(ink.bg, 0));
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w * .62, h);
    // 底边一行缩微文字，和钞票上的一样，放大才看得清
    ctx.fillStyle = ink.fg;
    ctx.globalAlpha = .6;
    ctx.font = '600 3.4px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    const unit = sp0.name + ' ';
    ctx.fillText(unit.repeat(Math.min(400, Math.ceil(w / Math.max(2, ctx.measureText(unit).width)))), 0, h - 7);
    ctx.globalAlpha = 1;
  }

  return { spec, draw };
})();
