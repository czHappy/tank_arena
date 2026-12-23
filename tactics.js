// A line-of-sight test against expanded wall rectangles.
function clearPath(a, b, walls, r) {
  return !walls.some(([x, y, w, h]) => {
    let lo = 0,
      hi = 1;
    for (const [min, max, start, d] of [
      [x - r, x + w + r, a.x, b.x - a.x],
      [y - r, y + h + r, a.y, b.y - a.y],
    ]) {
      if (!d) {
        if (start < min || start > max) return false;
        continue;
      }
      const t = (min - start) / d,
        u = (max - start) / d;
      lo = Math.max(lo, Math.min(t, u));
      hi = Math.min(hi, Math.max(t, u));
      if (lo > hi) return false;
    }
    return true;
  });
}
// Cache a graph of walkable corners, then search it when a wall blocks the target.
function navigatorFor(walls, bounds) {
  const points = [];
  for (const [x, y, w, h] of walls)
    for (const px of [x - 27, x + w + 27])
      for (const py of [y - 27, y + h + 27])
        if (!blocked(px, py, walls, R + 1, bounds)) points.push({ x: px, y: py });
  const links = points.map((a) => points.filter((b) => a !== b && clearPath(a, b, walls, R)));
  return (a, b) => {
    if (clearPath(a, b, walls, R)) return b;
    const costs = new Map(),
      first = new Map(),
      queue = new Set();
    for (const p of points)
      if (clearPath(a, p, walls, R)) {
        costs.set(p, dist(a, p));
        first.set(p, p);
        queue.add(p);
      }
    while (queue.size) {
      let best = Infinity,
        q;
      for (const p of queue) {
        const v = costs.get(p) + dist(p, b);
        if (v < best) {
          best = v;
          q = p;
        }
      }
      if (clearPath(q, b, walls, R)) return first.get(q);
      queue.delete(q);
      for (const p of links[points.indexOf(q)]) {
        const value = costs.get(q) + dist(q, p);
        if (value < (costs.get(p) ?? Infinity)) {
          costs.set(p, value);
          first.set(p, first.get(q));
          queue.add(p);
        }
      }
    }
    return b;
  };
}

// Optional helpers for the built-in agents. The engine only requires decide(view).
class Tactics {
  constructor(random) {
    this.random = random;
    this.side = random() < 0.5 ? -1 : 1;
  }

  selectTarget({ self, enemies, walls }, hpWeight = 0) {
    const score = (b) => dist(self, b) + (clearPath(self, b, walls, 6) ? 0 : 330) + hpWeight * b.hp;
    return enemies.reduce((best, next) => (score(next) < score(best) ? next : best));
  }

  engage({ self: a, walls, bullets, zone, rules, tick }, b, { range, strafe, lead, dodge }) {
    this.route ??= navigatorFor(walls, rules);
    if (this.random() < 0.045) this.side *= -1;
    const d = dist(a, b);
    const travel = Math.min(0.85, d / rules.shotSpeed) * lead;
    const point = { x: b.x + b.vx * travel, y: b.y + b.vy * travel };
    const visible = clearPath(a, b, walls, 6),
      target = visible && clearPath(a, point, walls, 6) ? point : b;
    const aim = Math.atan2(target.y - a.y, target.x - a.x);
    let dx = 0,
      dy = 0;
    if ((zone.active && dist(a, zone) > zone.radius - 62) || !visible) {
      const goal =
        zone.active && dist(a, zone) > zone.radius - 62
          ? blocked(zone.x, zone.y, walls, R, rules)
            ? { x: zone.x, y: zone.y - 50 }
            : zone
          : b;
      const p = this.route(a, goal),
        u = Math.atan2(p.y - a.y, p.x - a.x);
      dx = Math.cos(u);
      dy = Math.sin(u);
    } else {
      const u = Math.atan2(b.y - a.y, b.x - a.x),
        speed = clamp((d - range) / 50, -1, 1);
      dx = Math.cos(u) * speed - Math.sin(u) * this.side * strafe;
      dy = Math.sin(u) * speed + Math.cos(u) * this.side * strafe;
      if (blocked(a.x + dx * 24, a.y + dy * 24, walls, R, rules)) this.side *= -1;
    }
    let urgency = dodge;
    for (const p of bullets) {
      if (p.owner === a.id) continue;
      const vx = p.vx / rules.shotSpeed,
        vy = p.vy / rules.shotSpeed;
      const t = ((a.x - p.x) * vx + (a.y - p.y) * vy) / rules.shotSpeed;
      const cross = (a.y - p.y) * vx - (a.x - p.x) * vy;
      if (t > 0 && t < urgency && Math.abs(cross) < 35) {
        urgency = t;
        dx = -vy * Math.sign(cross || 1);
        dy = vx * Math.sign(cross || 1);
      }
    }
    return {
      dx: clamp(dx, -1, 1),
      dy: clamp(dy, -1, 1),
      aim,
      fire: (visible || tick % 90 === 0) && Math.abs(angleDiff(aim, a.angle)) < 0.23,
    };
  }
}
