const screenCanvas = document.querySelector("canvas"),
  ctx = screenCanvas.getContext("2d");
const terrain = document.createElement("canvas"),
  bg = terrain.getContext("2d"),
  res = 2;
for (const c of [screenCanvas, terrain]) {
  c.width = W * res;
  c.height = H * res;
  c.getContext("2d").scale(res, res);
}
function box(c, x, y, w, h, color) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
function line(c, x, y, u, v, color, width = 1) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(u, v);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function ring(c, x, y, r, color, width = 1, fill = false) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    c.fillStyle = color;
    c.fill();
  } else {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
}
function gradient(c, x, y, u, v, ...colors) {
  const g = c.createLinearGradient(x, y, u, v);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}
function light(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + "00");
  box(c, x - r, y - r, r * 2, r * 2, g);
}
function drawTerrain(map) {
  const c = bg,
    rng = random(42);
  box(c, 0, 0, W, H, "#09131e");
  light(c, 596, 370, 774, "#23465a8a");
  for (let x = 0; x <= W; x += 30) line(c, x, 0, x, H, x % 120 ? "#81b8df0e" : "#81b8df24");
  for (let y = 30; y <= H; y += 30) line(c, 0, y, W, y, y % 120 === 30 ? "#81b8df22" : "#81b8df0e");
  for (let x = 120; x < W; x += 120)
    for (let y = 30; y < H; y += 120) {
      line(c, x - 3, y, x + 3, y, "#9fd1ea50");
      line(c, x, y - 3, x, y + 3, "#9fd1ea50");
    }
  for (let i = 0; i < 17000; i++) {
    const s = rng() ** 6 * 1.6;
    box(c, rng() * W, rng() * H, s, s, "#91c8ed32");
  }
  c.save();
  c.translate(600, 390);
  ring(c, 0, 0, 104, "#92cbe323", 2);
  ring(c, 0, 0, 94, "#92cbe31a");
  c.setLineDash([5, 8]);
  ring(c, 0, 0, 77, "#92cbe335", 1.5);
  c.setLineDash([]);
  for (let i = 0; i < 4; i++) {
    line(c, 0, 89, 0, 115, "#92cbe347", 3);
    c.rotate(Math.PI / 2);
  }
  ring(c, 0, 0, 7, "#92cbe33a");
  c.restore();
  for (let i = 0; i < 2; i++) {
    c.save();
    if (i) {
      c.translate(W, H);
      c.rotate(Math.PI);
    }
    for (let x = 10; x < W; x += 10) box(c, x, 3, 1, x % 50 ? 4 : 9, "#91b8da48");
    for (let y = 10; y < H; y += 10) box(c, 3, y, y % 50 ? 4 : 9, 1, "#91b8da48");
    for (let x = 544; x < 660; x += 12) line(c, x, 11, x + 5, 4, "#77c7c455", 5);
    c.restore();
  }
  c.save();
  const zoom = W / current.rules.width;
  c.scale(zoom, zoom);
  for (const [x, y, w, h] of map.walls) {
    c.shadowColor = "#020611";
    c.shadowBlur = 18;
    c.shadowOffsetY = 9;
    box(c, x - 2, y - 2, w + 4, h + 8, "#040b13");
    c.shadowColor = "transparent";
    c.shadowOffsetY = 0;
  }
  for (const [x, y, w, h] of map.walls) {
    c.save();
    c.translate(x, y);
    if (h > w) {
      c.translate(w, 0);
      c.rotate(Math.PI / 2);
    }
    const l = Math.max(w, h),
      s = Math.min(w, h);
    box(c, 0, 0, l, s, "#546979");
    box(c, 0, 0, l, s - 4, gradient(c, 0, 0, 0, s, "#ecfbff", "#9fb8ca", "#8196ac"));
    box(c, 1, 1, l - 2, 2, "#ecfbff");
    box(c, 1, s - 5, l - 2, 1, "#d2e4f0");
    box(c, 1, s - 2, l - 2, 1, "#142a3c");
    for (let n = 0; n < l; n += 52) {
      if (n && l - n > 16) {
        box(c, n, 1, 1, s - 1, "#344a5b99");
        box(c, n + 1, 1, 1, s - 4, "#e3f8ffba");
      }
    }
    for (const k of [6, l - 6]) {
      ring(c, k, s / 2 - 1, 1.8, "#deeeff", 1, true);
      ring(c, k, s / 2 - 2, 1.7, "#506675", 1, true);
    }
    c.restore();
  }
  c.restore();
}
function tank(t) {
  const c = ctx,
    col = t.color;
  c.save();
  c.translate(t.x, t.y);
  light(c, 0, 0, 55, col + "32");
  c.save();
  c.rotate(t.hull);
  c.shadowColor = "#000";
  c.shadowBlur = 12;
  c.shadowOffsetY = 6;
  box(c, -22, -19, 44, 38, "#040912");
  c.shadowBlur = c.shadowOffsetY = 0;
  for (let side of [-1, 1]) {
    c.save();
    c.scale(1, side);
    box(c, -23, 11, 46, 10, "#030b12");
    box(c, -22, 12, 44, 8, col + "77");
    for (let j = -21; j <= 17; j += 5) {
      box(c, j, 12, 4, 8, "#152639");
      box(c, j, 13, 3, 6, col + "a0");
      box(c, j, 18, 3, 2, col);
    }
    box(c, -15, 10, 30, 5, col);
    box(c, -14, 10, 28, 2, "#fff7");
    c.restore();
  }
  box(c, -20, -11, 39, 22, col);
  box(c, -16, -10, 31, 20, "#101e2a");
  box(c, 16, -9, 3, 18, col + "bb");
  for (let k = -8; k < 9; k += 4) box(c, -20, k, 4, 2, "#051520");
  for (const s of [-1, 1]) box(c, 17, s * 12 - 2, 4, 4, "#e5ffff");
  c.restore();
  c.rotate(t.angle);
  box(c, 5, -5, 34, 10, "#020a14");
  box(c, 10, -3.5, 28, 7, col);
  box(c, 15, -3, 22, 2, "#fff9");
  box(c, 17, 1, 20, 2, "#08182099");
  box(c, 32, -5, 7, 10, col);
  box(c, 33, -3, 6, 6, "#0b1422");
  box(c, 37, -4, 2, 8, col);
  ring(c, 0, 0, 15, "#050d17", 1, true);
  ring(c, 0, 0, 12, col, 3.8);
  ring(c, 0, 0, 8, col + "59", 1, true);
  ring(c, 0, 0, 5.6, "#0a1620", 1, true);
  ring(c, 1, 0, 3.2, col, 1, true);
  box(c, -14, -3, 4, 6, col);
  c.restore();
}
function label(t, index) {
  const c = ctx,
    col = t.color;
  c.save();
  c.font = "bold " + (screenCanvas.clientWidth < 525 ? 30 : 21) + 'px "Trebuchet MS",Arial,sans-serif';
  c.textAlign = "center";
  const width = c.measureText(t.name).width + 14;
  const x = clamp(t.x, width / 2 + 3, current.rules.width - width / 2 - 3);
  let y = t.y < 78 ? t.y + 65 : t.y - 43;
  for (const p of current.tanks.slice(0, index))
    if (p.hp && Math.abs(x - p.x) < width && Math.abs(y - p.label) < 30)
      y = y < t.y ? t.y + 59 : t.y - 43;
  if (y > current.rules.height - 14 || y < 20) y = t.y < 69 ? t.y + 59 : t.y - 43;
  t.label = y;
  c.lineWidth = 5;
  c.strokeStyle = "#040b14";
  c.lineJoin = "round";
  c.strokeText(t.name, x, y);
  c.fillStyle = col;
  c.fillText(t.name, x, y);
  box(c, x - 26, y + 5, 52, 6, "#030c14");
  box(c, x - 25, y + 6, (50 * t.hp) / rules.hp, 4, col);
  for (let hp = rules.damage; hp < rules.hp; hp += rules.damage)
    box(c, x - 25 + (50 * hp) / rules.hp, y + 6, 1.3, 4, "#081520");
  c.restore();
}
function projectile(x, y, dir, col, length) {
  const c = ctx;
  c.save();
  c.translate(x, y);
  c.rotate(dir);
  const g = gradient(c, -length, 0, 0, 0, col + "00", col + "60", col);
  c.beginPath();
  c.moveTo(-length, 0);
  c.lineTo(0, -3.3);
  c.lineTo(0, 3.3);
  c.fillStyle = g;
  c.fill();
  line(c, -length, 0, 0, 0, g, 1.5);
  light(c, 0, 0, 19, col + "98");
  ring(c, 0, 0, 6, col, 1, true);
  ring(c, 0, 0, 3.5, "#f5ffff", 1, true);
  c.restore();
}
let particles = [];
function spark(e, col) {
  const burst = e.type === "out",
    size = burst ? 28 : 7;
  for (let i = 0; i < size; i++) {
    const a = Math.random() * Math.PI * 2,
      v = (burst ? 230 : 100) * Math.random();
    particles.push({
      x: e.x,
      y: e.y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      col: i % 3 ? col : "#fff",
      time: current.tick,
      life: (burst ? 32 : 15) * Math.random() + 5,
    });
  }
}
function paint() {
  const c = ctx;
  c.drawImage(terrain, 0, 0, W, H);
  c.save();
  const { width, height } = current.rules;
  c.scale(W / width, H / height);
  if (current.zone.active) {
    c.save();
    c.beginPath();
    c.rect(0, 0, width, height);
    c.arc(current.zone.x, current.zone.y, current.zone.radius, 0, Math.PI * 2, true);
    c.fillStyle = "#ff3c4929";
    c.fill("evenodd");
    ring(c, current.zone.x, current.zone.y, current.zone.radius, "#ff7966", 3);
    c.restore();
  }
  if (mode === "ready") {
    const rays = [
      [194, 0.08],
      [216, -0.08],
      [195, 0.18],
      [166, 0],
      [132, -0.21],
      [184, -0.12],
      [134, 0.52],
      [157, 0.32],
    ];
    current.tanks.forEach((t, i) => {
      let [l, d] = rays[i % rays.length],
        a = t.angle + d;
      if (t.x === 540) a = -0.48;
      if (t.x === 1076) a = 2.84;
      t.angle = t.hull = a;
      let n = 46;
      for (; n < l; n += 4)
        if (blocked(t.x + Math.cos(a) * n, t.y + Math.sin(a) * n, current.map.walls, 10, current.rules))
          break;
      if (n > 95 && i !== 3)
        projectile(t.x + Math.cos(a) * (n - 6), t.y + Math.sin(a) * (n - 6), a, t.color, n - 44);
    });
  }
  for (const b of current.bullets)
    projectile(b.x, b.y, Math.atan2(b.vy, b.vx), who(b.owner).color, Math.min(92, b.age * 7));
  for (const t of current.tanks) if (t.hp) tank(t);
  current.tanks.forEach((t, i) => {
    if (t.hp) label(t, i);
  });
  particles = particles.filter((p) => current.tick - p.time < p.life);
  for (const p of particles) {
    const t = current.tick - p.time;
    c.globalAlpha = 1 - t / p.life;
    line(
      c,
      p.x + (p.vx * t) / 60,
      p.y + (p.vy * t) / 60,
      p.x + (p.vx * (t + 3)) / 60,
      p.y + (p.vy * (t + 3)) / 60,
      p.col,
      3,
    );
  }
  c.restore();
}
