/// <reference path="../agent.d.ts" />
// Qwen4-Max · 弹性猎杀：按装填差自适应交战距离，威胁场评分移动，迭代截击瞄准。
registerAgent(
  class Qwen4Max extends TankAgent {
    static meta = {
      id: "qwen4-max",
      name: "Qwen4-Max",
      color: "#a78bfa",
      style: "弹性猎杀",
      version: "1.1",
    };
    side = this.random() < 0.5 ? -1 : 1;
    focus = "";
    /** @type {{x:number,y:number}[]|null} */
    nodes = null;
    /** @type {number[][]} */
    links = [];

    /** @param {Observation} view */
    decide({ self: s, enemies, bullets, walls, zone, rules: r, tick }) {
      const { speed, shotSpeed, hz, radius, shotRadius } = r;
      const hit = radius + shotRadius;
      const period = hz / r.decisionHz;
      const dist = (x = 0, y = 0) => Math.sqrt(x * x + y * y);
      const diff = (a = 0, b = 0) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
      const blocked = (x = 0, y = 0, pad = radius) => {
        if (x < pad || x > r.width - pad || y < pad || y > r.height - pad) return true;
        for (const w of walls)
          if (x > w[0] - pad && x < w[0] + w[2] + pad && y > w[1] - pad && y < w[1] + w[3] + pad)
            return true;
        return false;
      };
      // 线段与膨胀墙求交（slab 法），pad 为安全余量。
      const clear = (x = 0, y = 0, u = 0, v = 0, pad = radius) => {
        const ix = 1 / (u - x || 1e-9),
          iy = 1 / (v - y || 1e-9);
        for (const w of walls) {
          const a = (w[0] - pad - x) * ix,
            b = (w[0] + w[2] + pad - x) * ix,
            c = (w[1] - pad - y) * iy,
            d = (w[1] + w[3] + pad - y) * iy;
          if (Math.max(0, Math.min(a, b), Math.min(c, d)) <= Math.min(1, Math.max(a, b), Math.max(c, d)))
            return false;
        }
        return true;
      };

      // 选敌：射线通畅优先，兼顾残血收割、炮塔转向成本与目标连续性。
      const contacts = enemies.map((e) => {
        const d = dist(e.x - s.x, e.y - s.y);
        const visible = clear(s.x, s.y, e.x, e.y, shotRadius);
        const bearing = Math.atan2(e.y - s.y, e.x - s.x);
        const turn = Math.abs(diff(s.angle, bearing));
        const cost =
          d +
          (visible ? 0 : 340) +
          e.hp * 0.8 -
          (e.hp <= r.damage ? 70 : 0) +
          30 * turn -
          (this.focus === e.id ? 42 : 0);
        return { e, d, visible, bearing, cost };
      });
      const target = contacts.reduce((a, b) => (a.cost <= b.cost ? a : b));
      const { e, d, visible, bearing } = target;
      this.focus = e.id;

      // 收圈优先：靠近圈边即向圈内安全点转移。
      const zoneGap = dist(s.x - zone.x, s.y - zone.y);
      const escape = zone.active && zoneGap > zone.radius - 108;
      let gx = e.x,
        gy = e.y;
      if (escape) {
        gx = zone.x;
        gy = zone.y;
        if (blocked(gx, gy)) {
          outer: for (const ring of [40, 80, 120])
            for (let k = 0; k < 8; k++) {
              const a = (k * Math.PI) / 4;
              const x = zone.x + Math.cos(a) * ring,
                y = zone.y + Math.sin(a) * ring;
              if (!blocked(x, y)) {
                gx = x;
                gy = y;
                break outer;
              }
            }
        }
      }
      const routing = escape || !visible;
      // 墙后寻路：缓存角点图，每次决策跑一遍 Dijkstra 取首跳。
      if (routing && !clear(s.x, s.y, gx, gy)) {
        if (!this.nodes) {
          const p = radius + 6;
          const pts = [];
          for (const [x, y, w, h] of walls)
            for (const u of [x - p, x + w + p])
              for (const v of [y - p, y + h + p]) if (!blocked(u, v)) pts.push({ x: u, y: v });
          this.nodes = pts;
          this.links = pts.map((a) =>
            pts.map((b) => (a !== b && clear(a.x, a.y, b.x, b.y) ? dist(a.x - b.x, a.y - b.y) : Infinity)),
          );
        }
        const pts = this.nodes,
          n = pts.length;
        const g = new Array(n).fill(Infinity),
          first = new Array(n).fill(-1),
          done = new Array(n).fill(false);
        for (let i = 0; i < n; i++)
          if (clear(s.x, s.y, pts[i].x, pts[i].y)) {
            g[i] = dist(pts[i].x - s.x, pts[i].y - s.y);
            first[i] = i;
          }
        let best = Infinity,
          hop = -1;
        for (let iter = 0; iter < n; iter++) {
          let u = -1,
            low = Infinity;
          for (let i = 0; i < n; i++) if (!done[i] && g[i] < low) ((low = g[i]), (u = i));
          if (u < 0) break;
          done[u] = true;
          if (clear(pts[u].x, pts[u].y, gx, gy)) {
            const total = g[u] + dist(pts[u].x - gx, pts[u].y - gy);
            if (total < best) {
              best = total;
              hop = first[u];
            }
          }
          for (let v = 0; v < n; v++) {
            const w = this.links[u][v];
            if (w < Infinity && g[u] + w < g[v]) {
              g[v] = g[u] + w;
              first[v] = first[u];
            }
          }
        }
        if (hop >= 0) {
          gx = pts[hop].x;
          gy = pts[hop].y;
        }
      }

      // 逐帧推演敌方炮弹（含一次反弹），收集半秒内可能触及自身的威胁点。
      const horizon = period * 6;
      const threats = [];
      for (const b of bullets) {
        if (
          b.owner === s.id ||
          dist(s.x - b.x, s.y - b.y) > ((speed + shotSpeed) * horizon) / hz + hit + 16
        )
          continue;
        let { x, y, bounces } = b,
          vx = b.vx / hz,
          vy = b.vy / hz;
        for (let i = 1; i <= horizon && b.age + i <= r.shotLife; i++) {
          if (blocked(x + vx, y + vy, shotRadius)) {
            if (bounces++ >= r.bounces) break;
            const h = blocked(x + vx, y, shotRadius),
              v = blocked(x, y + vy, shotRadius);
            if (h || !v) vx = -vx;
            if (v || !h) vy = -vy;
          } else {
            x += vx;
            y += vy;
          }
          const reach = (speed * i) / hz + hit + 16;
          if ((x - s.x) ** 2 + (y - s.y) ** 2 < reach * reach) threats.push({ x, y, i });
        }
      }

      // 弹性距离：敌装填我就绪则压上，我装填敌就绪则拉开，多方混战保持外圈。
      const duel = enemies.length === 1;
      const crowded = contacts.filter((c) => c.d < 400 && c.visible).length > 1;
      const opening = e.cooldown - s.cooldown;
      const range = duel
        ? opening > 16 && d < 260
          ? 80
          : s.cooldown > 20 && e.cooldown <= 6
            ? 265
            : 200
        : crowded
          ? 320
          : 255;
      const approach = Math.max(-1, Math.min(1, (d - range) / 60));
      if (this.random() < 0.06) this.side *= -1;
      const desired = routing
        ? Math.atan2(gy - s.y, gx - s.x)
        : bearing + Math.atan2(this.side * 0.72, approach);

      // 候选移动评分：对齐期望方向 + 威胁场 + 掩体余量 + 圈约束 + 角落惩罚。
      const stride = (speed * period) / hz;
      let dx = 0,
        dy = 0,
        best = -Infinity;
      for (let k = -1; k < 36; k++) {
        const a = desired + ((k >= 24 ? (k - 24) * 2 : k) * Math.PI) / 12,
          f = k < 0 ? 0 : k < 24 ? 1 : 0.5;
        const ux = Math.cos(a) * f,
          uy = Math.sin(a) * f;
        const x = s.x + ux * stride,
          y = s.y + uy * stride;
        if (blocked(x, y)) continue;
        let score = 15 * Math.cos(a - desired) * f + (2.5 * (s.vx * ux + s.vy * uy)) / speed;
        let danger = 0;
        for (const q of threats) {
          const t = q.i / hz;
          let px = s.x + ux * speed * t,
            py = s.y + uy * speed * t;
          if (q.i > period && blocked(px, py)) {
            if (blocked(px, y)) px = x;
            if (blocked(px, py)) py = y;
          }
          const gap = dist(q.x - px, q.y - py) - hit;
          const risk = gap < 3 ? 900 + Math.max(0, -gap) * 6 : Math.max(0, 14 - gap) * 4;
          danger = Math.max(danger, risk / (1 + 5 * t));
        }
        score -= danger;
        if (blocked(x + ux * stride, y + uy * stride)) score -= routing ? 3 : 13;
        if (blocked(x, y, radius + 22)) score -= routing ? 1 : duel ? 9 : 6;
        if (blocked(x, y, radius + 10)) score -= routing ? 1 : duel ? 12 : 8;
        if (zone.active) score -= Math.max(0, dist(x - zone.x, y - zone.y) - zone.radius + 20) * 3;
        for (const c of contacts) {
          if (c.d > 450) continue;
          const gap = dist(c.e.x - x, c.e.y - y);
          if (gap < 2 * radius) score -= 70;
          if (c.visible) {
            const future = dist(c.e.x + 0.3 * c.e.vx - x, c.e.y + 0.3 * c.e.vy - y);
            if (duel) score -= Math.max(0, 150 - future) * 0.6;
            const safe = duel ? (c.e.cooldown > 18 ? 80 : 170) : 210;
            score -= Math.max(0, safe - gap) * (escape ? 0.3 : 1.1);
            if (c.e.id !== e.id) score -= Math.max(0, 380 - gap) * (escape ? 0.2 : 0.95);
            // 敌炮就绪且近距时，别站在其炮口射线上。
            if (duel && gap < 230 && c.e.cooldown <= period) {
              const ex = x - c.e.x,
                ey = y - c.e.y,
                co = Math.cos(c.e.angle),
                si = Math.sin(c.e.angle);
              if (ex * co + ey * si > 0) score -= Math.max(0, 55 - Math.abs(ey * co - ex * si)) * 0.6;
            }
          }
        }
        // 至少保留一条退路，避免退进角落被动挨打。
        const edgeX = Math.min(x, r.width - x) - radius,
          edgeY = Math.min(y, r.height - y) - radius;
        const exit = Math.max(edgeX, edgeY);
        score -= Math.max(0, 100 - exit) * 2.5;
        score -= Math.max(0, 30 - Math.min(edgeX, edgeY)) * 0.7;
        if (!f && exit < 110) score -= 11;
        if (score > best) {
          best = score;
          dx = ux;
          dy = uy;
        }
      }

      // 迭代解截击时间，再沿目标速度逐步追踪，撞墙即停，避免瞄进掩体。
      let time = Math.min(0.7, d / shotSpeed);
      for (let i = 0; i < 3; i++) {
        const px = e.x + e.vx * time,
          py = e.y + e.vy * time;
        time = Math.min(0.7, dist(px - s.x, py - s.y) / shotSpeed);
      }
      let tx = e.x,
        ty = e.y;
      const steps = Math.max(1, Math.ceil(time * 20));
      for (let i = 0; i < steps; i++) {
        const x = tx + (e.vx * time) / steps,
          y = ty + (e.vy * time) / steps;
        if (!blocked(x, ty)) tx = x;
        if (!blocked(tx, y)) ty = y;
      }
      const lead = d < 170 ? 0.94 : 0.86;
      const ax = e.x + (tx - e.x) * lead,
        ay = e.y + (ty - e.y) * lead;
      const aim = clear(s.x, s.y, ax, ay, shotRadius) ? Math.atan2(ay - s.y, ax - s.x) : bearing;
      const tolerance = r.turn / hz + Math.min(0.2, (hit * 0.7) / Math.max(1, d));
      const fire = (visible || (d < 90 && tick % 30 === 0)) && Math.abs(diff(aim, s.angle)) < tolerance;
      return { dx, dy, aim, fire };
    }
  },
);