/// <reference path="../agent.d.ts" />
// minimax-m4 · 掩体暗射：装填时躲进掩体，就绪后探头射击；目标在墙后时借墙面反弹命中。
registerAgent(
  class MinimaxM4 extends TankAgent {
    static meta = {
      id: "minimax-m4",
      name: "minimax-m4",
      color: "#e5e7eb",
      style: "掩体暗射",
      version: "1.1",
    };
    side = this.random() < 0.5 ? -1 : 1;
    focus = "";
    /** @type {{x:number,y:number}[]|null} */
    nodes = null;
    /** @type {number[][]} */
    links = [];

    /** @param {Observation} view */
    decide({ self: s, enemies, bullets, walls, zone, rules: r }) {
      const { speed, shotSpeed, hz, radius, shotRadius } = r;
      const W = r.width,
        H = r.height;
      const hit = radius + shotRadius;
      const period = hz / r.decisionHz;
      const dist = (x, y) => Math.sqrt(x * x + y * y);
      const diff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
      const blocked = (x, y, pad = radius) => {
        if (x < pad || y < pad || x > W - pad || y > H - pad) return true;
        for (const w of walls)
          if (x > w[0] - pad && x < w[0] + w[2] + pad && y > w[1] - pad && y < w[1] + w[3] + pad) return true;
        return false;
      };
      // 线段与膨胀墙求交（slab 法）。
      const clear = (x, y, u, v, pad) => {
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
      // 沿目标当前速度外推 t 秒，撞墙即停。
      const trace = (e, t) => {
        let x = e.x,
          y = e.y;
        const n = Math.max(1, Math.ceil(t * 20));
        for (let i = 0; i < n; i++) {
          const nx = x + (e.vx * t) / n,
            ny = y + (e.vy * t) / n;
          if (!blocked(nx, y)) x = nx;
          if (!blocked(x, ny)) y = ny;
        }
        return { x, y };
      };

      // 选敌：优先视线通畅、正在装填（刚开过炮）和残血的目标。
      const contacts = enemies.map((e) => {
        const d = dist(e.x - s.x, e.y - s.y);
        const visible = clear(s.x, s.y, e.x, e.y, shotRadius);
        const bearing = Math.atan2(e.y - s.y, e.x - s.x);
        const cost =
          d +
          (visible ? 0 : 240) +
          e.hp * 0.7 -
          (e.hp <= r.damage ? 80 : 0) +
          (e.cooldown > 16 ? -40 : 0) +
          26 * Math.abs(diff(s.angle, bearing)) -
          (this.focus === e.id ? 40 : 0);
        return { e, d, visible, bearing, cost };
      });
      const target = contacts.reduce((a, b) => (a.cost <= b.cost ? a : b));
      const { e, d, visible, bearing } = target;
      this.focus = e.id;

      // 直射：迭代解截击时间。
      let time = Math.min(0.7, d / shotSpeed),
        p = e;
      for (let i = 0; i < 3; i++) {
        p = trace(e, time);
        time = Math.min(0.7, dist(p.x - s.x, p.y - s.y) / shotSpeed);
      }
      const lead = d < 170 ? 0.94 : 0.86;
      const ax = e.x + (p.x - e.x) * lead,
        ay = e.y + (p.y - e.y) * lead;
      /** @type {{aim:number,span:number,bank:boolean}|null} */
      let shot = null;
      if (visible && clear(s.x, s.y, ax, ay, shotRadius))
        shot = { aim: Math.atan2(ay - s.y, ax - s.x), span: dist(ax - s.x, ay - s.y), bank: false };

      // 反弹射击：把目标镜像到每个墙面（含边界）背面，校验两段路径通畅后取最短者。
      if (!shot) {
        const planes = [];
        for (const [l, t, w, h] of walls) {
          planes.push([0, l - shotRadius, t - shotRadius, t + h + shotRadius]);
          planes.push([0, l + w + shotRadius, t - shotRadius, t + h + shotRadius]);
          planes.push([1, t - shotRadius, l - shotRadius, l + w + shotRadius]);
          planes.push([1, t + h + shotRadius, l - shotRadius, l + w + shotRadius]);
        }
        planes.push([0, shotRadius, 0, H], [0, W - shotRadius, 0, H], [1, shotRadius, 0, W], [1, H - shotRadius, 0, W]);
        // 引擎在越线前一帧的位置反弹，等效反射面比墙面略靠外半个步长。
        const half = shotSpeed / hz / 2;
        let bestSpan = 900;
        for (const [axis, pos, lo, hi] of planes) {
          const side = axis ? pos - s.y : pos - s.x;
          if (!side) continue;
          const sg = side > 0 ? 1 : -1;
          const mirror = pos - sg * half;
          let span = dist(e.x - s.x, e.y - s.y) * 1.3,
            ok = true,
            ux = 0,
            uy = 0;
          for (let pass = 0; pass < 2 && ok; pass++) {
            const q = trace(e, Math.min(0.8, span / shotSpeed));
            ux = axis ? q.x - s.x : 2 * mirror - q.x - s.x;
            uy = axis ? 2 * mirror - q.y - s.y : q.y - s.y;
            const k = side / (axis ? uy : ux);
            if (!(k > 0.05 && k < 0.95)) {
              ok = false;
              break;
            }
            const bx = s.x + ux * k,
              by = s.y + uy * k;
            if ((axis ? bx : by) < lo || (axis ? bx : by) > hi) {
              ok = false;
              break;
            }
            const len = dist(ux, uy) || 1;
            const ix = (ux / len) * 3,
              iy = (uy / len) * 3;
            const preX = bx - ix,
              preY = by - iy,
              postX = bx + (axis ? ix : -ix),
              postY = by + (axis ? -iy : iy);
            if (blocked(preX, preY, shotRadius) || blocked(postX, postY, shotRadius)) {
              ok = false;
              break;
            }
            if (!clear(s.x, s.y, preX, preY, shotRadius) || !clear(postX, postY, q.x, q.y, shotRadius)) {
              ok = false;
              break;
            }
            span = dist(bx - s.x, by - s.y) + dist(q.x - bx, q.y - by);
          }
          if (ok && span < bestSpan) {
            bestSpan = span;
            shot = { aim: Math.atan2(uy, ux), span, bank: true };
          }
        }
      }

      // 收圈：靠近圈边即向圈内安全点转移；圈已明显收小时，边打边往圈心靠。
      const zoneGap = dist(s.x - zone.x, s.y - zone.y);
      const escape = zone.active && zoneGap > zone.radius - 130;
      const inward = zone.active && zoneGap > zone.radius * 0.5;
      let gx = e.x,
        gy = e.y;
      if (escape || inward) {
        gx = zone.x;
        gy = zone.y;
        if (blocked(gx, gy)) {
          outer: for (const ring of [40, 80, 120])
            for (let k = 0; k < 8; k++) {
              const a = (k * Math.PI) / 4,
                x = zone.x + Math.cos(a) * ring,
                y = zone.y + Math.sin(a) * ring;
              if (!blocked(x, y)) {
                gx = x;
                gy = y;
                break outer;
              }
            }
        }
      }
      const needRoute = escape || (inward && !clear(s.x, s.y, gx, gy)) || (!visible && !shot);
      // 墙后寻路：缓存角点图，每次决策跑一遍 Dijkstra 取首跳。
      if (needRoute && !clear(s.x, s.y, gx, gy)) {
        if (!this.nodes) {
          const pad = radius + 6,
            pts = [];
          for (const [x, y, w, h] of walls)
            for (const u of [x - pad, x + w + pad])
              for (const v of [y - pad, y + h + pad]) if (!blocked(u, v)) pts.push({ x: u, y: v });
          this.nodes = pts;
          this.links = pts.map((a) =>
            pts.map((b) => (a !== b && clear(a.x, a.y, b.x, b.y, radius) ? dist(a.x - b.x, a.y - b.y) : Infinity)),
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
        let bestPath = Infinity,
          hop = -1;
        for (let iter = 0; iter < n; iter++) {
          let u = -1,
            low = Infinity;
          for (let i = 0; i < n; i++)
            if (!done[i] && g[i] < low) {
              low = g[i];
              u = i;
            }
          if (u < 0) break;
          done[u] = true;
          if (clear(pts[u].x, pts[u].y, gx, gy)) {
            const total = g[u] + dist(pts[u].x - gx, pts[u].y - gy);
            if (total < bestPath) {
              bestPath = total;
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
        if (b.owner === s.id || dist(s.x - b.x, s.y - b.y) > ((speed + shotSpeed) * horizon) / hz + hit + 16) continue;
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

      // 交战距离：敌装填我已就绪则压上，其余时间保持中距离绕行；圈缩小时把距离压进圈内。
      const duel = enemies.length === 1;
      const ready = s.cooldown <= period;
      let range = duel ? (e.cooldown > 20 && ready && d < 280 ? 120 : 215) : 275;
      if (zone.active) range = Math.min(range, Math.max(70, zone.radius * 0.6));
      // 收圈期掩体稀缺，降低躲藏权重，避免为了躲而站到圈外。
      const cover = zone.active ? 0.35 : 1;
      const approach = Math.max(-1, Math.min(1, (d - range) / 60));
      if (this.random() < 0.07) this.side *= -1;
      const desired =
        escape || inward ? Math.atan2(gy - s.y, gx - s.x) : bearing + Math.atan2(this.side * 0.8, approach);

      // 候选移动评分：避弹 + 暴露度（装填时躲掩体、就绪时探头）+ 绕开敌炮口 + 圈与角落约束。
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
        let score = 14 * Math.cos(a - desired) * f + (2.5 * (s.vx * ux + s.vy * uy)) / speed;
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
        if (blocked(x + ux * stride, y + uy * stride)) score -= needRoute ? 3 : 12;
        if (blocked(x, y, radius + 20)) score -= needRoute ? 1 : 7;
        if (blocked(x, y, radius + 10)) score -= needRoute ? 1 : 9;
        if (zone.active) {
          const gap = dist(x - zone.x, y - zone.y) - zone.radius;
          score -= Math.max(0, gap + 35) * 4 + Math.max(0, gap + zone.radius * 0.4) * 0.15;
        }
        for (const c of contacts) {
          if (c.d > 520) continue;
          const gap = dist(c.e.x - x, c.e.y - y);
          if (gap < 2 * radius) score -= 70;
          if (!clear(x, y, c.e.x, c.e.y, shotRadius)) continue;
          const near = Math.max(0.3, Math.min(1.4, 1.5 - gap / 280));
          if (c.e.cooldown <= 14) {
            // 敌人就绪：暴露在其视线里最危险，自己装填时更甚；被其炮口正对再扣分。
            score -= (escape ? 3 : 8 * cover) * near * (ready ? 1 : 1.7);
            const arc = Math.abs(diff(Math.atan2(y - c.e.y, x - c.e.x), c.e.angle));
            if (arc < 0.5) score -= 7 * cover * (1 - arc / 0.5) * near;
          } else {
            score += 3; // 敌人装填中，露头是机会
          }
          if (c.e.id === e.id) score += ready ? 6 : 2;
        }
        const edgeX = Math.min(x, W - x) - radius,
          edgeY = Math.min(y, H - y) - radius,
          exit = Math.max(edgeX, edgeY);
        score -= Math.max(0, 100 - exit) * 2.5;
        score -= Math.max(0, 30 - Math.min(edgeX, edgeY)) * 0.7;
        if (!f && exit < 110) score -= 11;
        if (score > best) {
          best = score;
          dx = ux;
          dy = uy;
        }
      }

      const aim = shot ? shot.aim : bearing;
      const span = shot ? shot.span : d;
      const tol = r.turn / hz + Math.min(shot && shot.bank ? 0.1 : 0.18, (hit * 0.6) / Math.max(40, span));
      const fire = !!shot && Math.abs(diff(aim, s.angle)) < tol;
      return { dx, dy, aim, fire };
    }
  },
);