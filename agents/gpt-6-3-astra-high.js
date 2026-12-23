/// <reference path="../agent.d.ts" />
registerAgent(
  class AstraHigh extends TankAgent {
    static meta = {
      id: "gpt-6-3-astra-high",
      name: "GPT-6-3-Astra-High",
      color: "#c4fa68",
      style: "预判反击",
      version: "1.1",
    };
    side = this.random() < 0.5 ? -1 : 1;
    focus = "";
    /** @type {{x:number,y:number}[]} */
    corners = [];
    /** @type {number[][]} */
    paths = [];

    /** @param {Observation} view */
    decide({ self: s, enemies, bullets, zone, walls, rules: r }) {
      const { speed, shotSpeed, hz, radius, shotRadius } = r;
      const hit = radius + shotRadius;
      const period = hz / r.decisionHz;
      const distance = (x = 0, y = 0) => Math.sqrt(x * x + y * y);
      const diff = (a = 0, b = 0) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
      const blocked = (x = 0, y = 0, pad = radius) => {
        if (x < pad || x > r.width - pad || y < pad || y > r.height - pad) return true;
        for (const w of walls)
          if (x > w[0] - pad && x < w[0] + w[2] + pad && y > w[1] - pad && y < w[1] + w[3] + pad)
            return true;
        return false;
      };
      // Intersect a swept segment with each expanded wall.
      const clear = (x = 0, y = 0, u = 0, v = 0, pad = radius) => {
        const ix = 1 / (u - x || 1e-9),
          iy = 1 / (v - y || 1e-9);
        for (const w of walls) {
          const a = (w[0] - pad - x) * ix,
            b = (w[0] + w[2] + pad - x) * ix;
          const c = (w[1] - pad - y) * iy,
            d = (w[1] + w[3] + pad - y) * iy;
          if (Math.max(0, Math.min(a, b), Math.min(c, d)) <= Math.min(1, Math.max(a, b), Math.max(c, d)))
            return false;
        }
        return true;
      };

      // Prefer an open firing lane, a quick finish and continuity while turning.
      const contacts = enemies.map((e) => {
        const d = distance(e.x - s.x, e.y - s.y);
        const visible = clear(s.x, s.y, e.x, e.y, shotRadius);
        const bearing = Math.atan2(e.y - s.y, e.x - s.x);
        const turn = Math.abs(diff(s.angle, bearing));
        const cost =
          d +
          (visible ? 0 : 350) +
          e.hp * 0.9 +
          (e.hp <= r.damage ? -60 : 0) +
          35 * turn -
          (this.focus === e.id ? 45 : 0);
        return { e, d, visible, bearing, cost };
      });
      const target = contacts.reduce((a, b) => (a.cost <= b.cost ? a : b));
      const { e, d, visible, bearing } = target;
      this.focus = e.id;
      const zoneDistance = distance(s.x - zone.x, s.y - zone.y);
      const escape = zone.active && zoneDistance > zone.radius - 78;
      let gx = escape ? zone.x : e.x,
        gy = escape ? zone.y : e.y;
      if (escape && blocked(gx, gy)) gy -= radius * 2;
      const routing = escape || !visible;
      // Cache all-pairs distances between walkable corners. Only the two endpoints change.
      if (routing && !clear(s.x, s.y, gx, gy)) {
        const pts = this.corners;
        if (!pts.length) {
          const p = radius + 5;
          for (const [x, y, w, h] of walls)
            for (const u of [x - p, x + w + p])
              for (const v of [y - p, y + h + p]) {
                if (!blocked(u, v)) pts.push({ x: u, y: v });
              }
          const paths = (this.paths = pts.map((a) =>
            pts.map((b) => (clear(a.x, a.y, b.x, b.y) ? distance(a.x - b.x, a.y - b.y) : Infinity)),
          ));
          for (let k = 0; k < paths.length; k++) {
            const row = paths[k];
            for (const from of paths)
              for (let j = 0; j < pts.length; j++) from[j] = Math.min(from[j], from[k] + row[j]);
          }
        }
        const ends = pts.map((p) => (clear(p.x, p.y, gx, gy) ? distance(p.x - gx, p.y - gy) : Infinity));
        let best = Infinity;
        pts.forEach((a, i) => {
          const start = distance(a.x - s.x, a.y - s.y);
          if (start < 3 || !clear(s.x, s.y, a.x, a.y)) return;
          for (let j = 0; j < pts.length; j++) {
            const cost = start + this.paths[i][j] + ends[j];
            if (cost < best) {
              best = cost;
              gx = a.x;
              gy = a.y;
            }
          }
        });
      }

      // Predict live shells at the same frame rate as the match, including ricochets.
      const horizon = period * 5;
      const threats = [];
      for (const bullet of bullets) {
        if (
          bullet.owner === s.id ||
          distance(s.x - bullet.x, s.y - bullet.y) > ((speed + shotSpeed) * horizon) / hz + hit + 15
        )
          continue;
        let { x, y, bounces } = bullet,
          vx = bullet.vx / hz,
          vy = bullet.vy / hz;
        for (let i = 1; i <= horizon && bullet.age + i <= r.shotLife; i++) {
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
          const reach = (speed * i) / hz + hit + 18;
          if ((x - s.x) ** 2 + (y - s.y) ** 2 < reach * reach) threats.push({ x, y, i });
        }
      }

      // Press during an enemy reload. Otherwise leave enough distance to sidestep.
      const opening = e.cooldown - s.cooldown;
      const duel = enemies.length === 1;
      const crowded = contacts.filter((c) => c.d < 385 && c.visible).length > 1;
      const range = duel ? (opening > 19 && d < 255 ? 75 : 199) : crowded ? 330 : 258;
      const approach = Math.max(-1, Math.min(1, (d - range) / 55));
      if (this.random() < 0.065) this.side *= -1;
      const goal = routing
        ? Math.atan2(gy - s.y, gx - s.x)
        : bearing + Math.atan2(this.side * 0.69, approach);
      const stride = (speed * period) / hz;
      let dx = 0,
        dy = 0,
        best = -Infinity;
      // Re-plan every decision. Check full and partial moves against the predicted shell paths.
      for (let k = -1; k < 36; k++) {
        const a = goal + ((k >= 24 ? (k - 24) * 2 : k) * Math.PI) / 12,
          f = k < 0 ? 0 : k < 24 ? 1 : 0.5;
        const ux = Math.cos(a) * f,
          uy = Math.sin(a) * f;
        const x = s.x + ux * stride,
          y = s.y + uy * stride;
        if (blocked(x, y)) continue;
        let score = 16 * Math.cos(a - goal) * f + (3 * (s.vx * ux + s.vy * uy)) / speed;
        let danger = 0;
        for (const q of threats) {
          const t = q.i / hz;
          let px = s.x + ux * speed * t,
            py = s.y + uy * speed * t;
          if (q.i > period && blocked(px, py)) {
            if (blocked(px, y)) px = x;
            if (blocked(px, py)) py = y;
          }
          const gap = distance(q.x - px, q.y - py) - hit;
          const risk = gap < 2 ? 1000 + Math.max(0, -gap) * 6 : Math.max(0, 13 - gap) * 4;
          danger = Math.max(danger, risk / (1 + 6 * t));
        }
        score -= danger;
        // Leave clearance to finish a dodge, but permit tight turns around cover.
        if (blocked(x + ux * stride, y + uy * stride)) score -= routing ? 3 : 14;
        if (blocked(x, y, radius + 24)) score -= routing ? 1 : duel ? 10 : 6;
        if (blocked(x, y, radius + 10)) score -= routing ? 1 : duel ? 13 : 8;
        if (zone.active) score -= Math.max(0, distance(x - zone.x, y - zone.y) - zone.radius + 18) * 3;
        for (const c of contacts) {
          if (c.d > 440) continue;
          const gap = distance(c.e.x - x, c.e.y - y);
          if (gap < 2 * radius) score -= 80;
          if (c.visible) {
            // Avoid being pinned at a wall by a rapidly closing opponent.
            const futureGap = distance(c.e.x + 0.3 * c.e.vx - x, c.e.y + 0.3 * c.e.vy - y);
            if (duel) score -= Math.max(0, 155 - futureGap) * 0.64;
            const safe = duel ? (c.e.cooldown > 20 ? 75 : 175) : 215;
            score -= Math.max(0, safe - gap) * (escape ? 0.25 : 1.1);
            if (c.e.id !== e.id) score -= Math.max(0, 390 - gap) * (escape ? 0.18 : 1.05);
            if (duel && gap < 235 && c.e.cooldown <= period) {
              const ex = x - c.e.x,
                ey = y - c.e.y,
                co = Math.cos(c.e.angle),
                si = Math.sin(c.e.angle);
              const perp = Math.abs(ey * co - ex * si);
              if (ex * co + ey * si > 0) score -= Math.max(0, 55 - perp) * 0.61;
            }
          }
        }
        // Distance alone rewards retreating all the way into a corner. Keep a lane
        // open on at least one side, even if we must pass slightly closer to an enemy.
        const edgeX = Math.min(x, r.width - x) - radius;
        const edgeY = Math.min(y, r.height - y) - radius;
        const exitRoom = Math.max(edgeX, edgeY);
        score -= Math.max(0, 96 - exitRoom) * 2.7;
        score -= Math.max(0, 33 - Math.min(edgeX, edgeY)) * 0.75;
        if (!f && exitRoom < 115) score -= 12;
        if (score > best) {
          best = score;
          dx = ux;
          dy = uy;
        }
      }

      // Solve the intercept time, tracing the target up to the first wall.
      const rx = e.x - s.x,
        ry = e.y - s.y;
      const dot = rx * e.vx + ry * e.vy,
        den = shotSpeed ** 2 - e.vx ** 2 - e.vy ** 2;
      const time = Math.min(0.68, (dot + Math.sqrt(dot * dot + den * d * d)) / den);
      let tx = e.x,
        ty = e.y;
      const steps = Math.ceil(time * 20);
      for (let i = 0; i < steps; i++) {
        const x = tx + (e.vx * time) / steps,
          y = ty + (e.vy * time) / steps;
        if (!blocked(x, ty)) tx = x;
        if (!blocked(tx, y)) ty = y;
      }
      const lead = d < 170 ? 0.93 : 0.85;
      const ax = e.x + (tx - e.x) * lead,
        ay = e.y + (ty - e.y) * lead;
      const aim = clear(s.x, s.y, ax, ay, shotRadius) ? Math.atan2(ay - s.y, ax - s.x) : bearing;
      const tolerance = r.turn / hz + Math.min(0.21, (hit * 0.65) / d);
      const fire = visible && Math.abs(diff(aim, s.angle)) < tolerance;
      return { dx, dy, aim, fire };
    }
  },
);
