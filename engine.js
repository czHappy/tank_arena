"use strict";
const W = 1200,
  H = 780,
  R = 21,
  STEP = 60;
// All tanks share these limits, regardless of their strategy.
const rules = Object.freeze({
  width: W,
  height: H,
  radius: R,
  hz: STEP,
  decisionHz: 10,
  speed: 146,
  turn: Math.PI * 2,
  shotSpeed: 440,
  shotRadius: 5,
  shotLife: 180,
  bounces: 1,
  damage: 25,
  reload: 48,
  hp: 100,
  shrinkAt: 35,
  closeAt: 65,
  zoneDps: 20,
});
const maps = [
  {
    name: "霓虹要塞",
    walls: [
      [218, 122, 168, 20],
      [148, 260, 20, 140],
      [300, 260, 20, 136],
      [320, 376, 115, 20],
      [510, 218, 180, 20],
      [765, 116, 20, 150],
      [785, 246, 180, 20],
      [1032, 380, 20, 140],
      [880, 384, 20, 136],
      [765, 384, 115, 20],
      [814, 638, 168, 20],
      [510, 542, 180, 20],
      [415, 514, 20, 150],
      [235, 514, 180, 20],
    ],
  },
  {
    name: "交叉火线",
    walls: [
      [180, 210, 240, 22],
      [398, 232, 22, 72],
      [780, 210, 240, 22],
      [780, 232, 22, 72],
      [180, 548, 240, 22],
      [398, 476, 22, 72],
      [780, 548, 240, 22],
      [780, 476, 22, 72],
      [589, 115, 22, 140],
      [589, 525, 22, 140],
      [494, 379, 212, 22],
    ],
  },
  {
    name: "回声走廊",
    walls: [
      [230, 112, 22, 208],
      [230, 460, 22, 208],
      [948, 112, 22, 208],
      [948, 460, 22, 208],
      [380, 155, 200, 22],
      [620, 603, 200, 22],
      [380, 320, 22, 190],
      [798, 270, 22, 190],
      [535, 298, 130, 20],
      [535, 462, 130, 20],
    ],
  },
];
const spawns = [
  [116, 152],
  [1084, 628],
  [894, 138],
  [306, 642],
  [540, 390],
  [1076, 280],
  [124, 526],
  [658, 675],
];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
function inside(x, y, [l, t, w, h], r = 0) {
  return x > l - r && x < l + w + r && y > t - r && y < t + h + r;
}
function blocked(x, y, walls, r = R, bounds = rules) {
  return (
    x < r ||
    y < r ||
    x > bounds.width - r ||
    y > bounds.height - r ||
    walls.some((w) => inside(x, y, w, r))
  );
}
function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const registry = [];
function registerAgent(entry) {
  // Support existing factory-style plugins through the same match lifecycle.
  const a = typeof entry === "function" ? classToSpec(entry) : entry;
  if (a && Object.keys(a).some((key) => Object.hasOwn(rules, key) || key === "rules"))
    throw Error("坦克参数由引擎统一设定，角色不能覆盖对战规则");
  if (registry.some((b) => b.id === a?.id)) throw Error("智能体 ID 已存在，请更换 ID 或刷新页面后重试");
  if (
    typeof a.id !== "string" ||
    typeof a.color !== "string" ||
    (a.version != null && typeof a.version !== "string") ||
    !/^[a-z][a-z0-9_-]{0,23}$/.test(a.id) ||
    !/^#[a-f0-9]{6}$/i.test(a.color) ||
    typeof a.name !== "string" ||
    !a.name.trim() ||
    a.name.length > 24 ||
    typeof a.style !== "string" ||
    a.style.length > 8 ||
    typeof a.create !== "function"
  )
    throw Error("请检查智能体 ID、名称、颜色、策略标签和工厂函数");
  const { id, name, color, style, version, create } = a;
  registry.push({ id, name, color, style, version, create });
}
// Each trusted file has its own lexical scope. This does not sandbox its code.
function loadStrategy(source) {
  const entries = [];
  const install = new Function("registerAgent", "TankAgent", "Tactics", '"use strict";\n' + source);
  install((spec) => entries.push(spec), TankAgent, Tactics);
  if (entries.length !== 1) throw Error("每个文件必须调用一次 registerAgent");
  registerAgent(entries[0]);
  return registry.at(-1);
}
function tankState({ id, x, y, angle, hp, kills, cooldown, damage, vx, vy }) {
  return { id, x, y, angle, hp, kills, cooldown, damage, vx, vy };
}
function control(input, tank) {
  const n = (x) => (Number.isFinite(x) ? clamp(x, -1, 1) : 0);
  const x = n(input?.dx),
    y = n(input?.dy),
    len = Math.max(1, Math.hypot(x, y));
  return {
    dx: x / len,
    dy: y / len,
    aim: Number.isFinite(input?.aim) ? input.aim % (2 * Math.PI) : tank.angle,
    fire: input?.fire === true,
  };
}
// Keep the original spawn pool and shuffle for existing seeds. Add widely spaced
// cells for larger rosters, expanding the border only when the grid fills up.
function layoutFor(base, count) {
  for (let scale = 1; ; scale++) {
    const offsetX = ((scale - 1) * W) / 2,
      offsetY = ((scale - 1) * H) / 2;
    const limits =
      scale === 1 ? rules : Object.freeze({ ...rules, width: W * scale, height: H * scale });
    const walls = base.walls.map(([x, y, w, h]) => [x + offsetX, y + offsetY, w, h]);
    const places = spawns.map(([x, y]) => [
      x + offsetX,
      (blocked(x, y, base.walls) ? 310 : y) + offsetY,
    ]);
    const layout = { map: { ...base, walls }, limits, places };
    if (places.length >= count) return layout;
    const cells = [];
    const spacing = 3 * R;
    for (let y = 85; y <= limits.height - 85; y += spacing) {
      for (let x = 70; x <= limits.width - 70; x += spacing) {
        if (!blocked(x, y, walls, R + 8, limits)) cells.push({ x, y, gap: Infinity });
      }
    }
    if (cells.length + places.length < count) continue;
    const update = ([x, y]) => {
      for (const cell of cells) cell.gap = Math.min(cell.gap, (cell.x - x) ** 2 + (cell.y - y) ** 2);
    };
    places.forEach(update);
    while (places.length < count && cells.length) {
      const cell = cells.reduce((a, b) => (a.gap >= b.gap ? a : b));
      if (cell.gap < spacing ** 2) break;
      places.push([cell.x, cell.y]);
      update(places.at(-1));
    }
    if (places.length >= count) return layout;
  }
}
class Match {
  constructor(players, map = 0, seed = 1, preview = false) {
    const { map: field, limits, places } = layoutFor(maps[map], players.length);
    this.map = field;
    this.rules = limits;
    this.initialRadius = 730 * (limits.width / W);
    this.seed = seed;
    this.tick = 0;
    this.events = [];
    this.bullets = [];
    this.result = null;
    this.zone = { x: limits.width / 2, y: limits.height / 2, radius: this.initialRadius, active: false };
    const rng = random(seed);
    const defaultPreview =
      preview && players.every((a) => registry.includes(a) && registry.indexOf(a) < places.length);
    if (!preview)
      for (let i = places.length - 1; i > 0; i--) {
        let j = Math.floor(rng() * (i + 1));
        [places[i], places[j]] = [places[j], places[i]];
      }
    this.tanks = players.map((a, i) => {
      const [x, y] = places[defaultPreview ? registry.indexOf(a) : i];
      const angle = Math.atan2(this.zone.y - y, this.zone.x - x);
      const t = {
        ...a,
        x,
        y,
        angle,
        hull: angle,
        hp: rules.hp,
        kills: 0,
        damage: 0,
        cooldown: 0,
        shots: 0,
        hits: 0,
        vx: 0,
        vy: 0,
        log: [],
        place: 0,
        errors: 0,
        tie: rng(),
      };
      t.initial = tankState(t);
      if (!preview)
        try {
          t.decide = a.create({ random: random(Math.floor(rng() * 4294967296)) });
        } catch {
          t.decide = null;
        }
      return t;
    });
  }
  emit(type, fields = {}) {
    this.events.push({ tick: this.tick, type, ...fields });
  }
  decide(live) {
    const snapshot = {
      tick: this.tick,
      walls: this.map.walls,
      zone: this.zone,
      bullets: this.bullets,
    };
    const states = live.map(tankState);
    live.forEach((t, i) => {
      try {
        // Never give an unbound legacy callback the live tank as its receiver.
        const decide = t.decide;
        const view = structuredClone({
          ...snapshot,
          self: states[i],
          enemies: states.filter((_, j) => j !== i),
        });
        const input = decide({ ...view, rules: this.rules });
        if (typeof input?.then === "function") {
          Promise.resolve(input).catch(() => {});
          throw Error("决策必须同步返回");
        }
        t.cmd = control(input, t);
      } catch {
        t.cmd = control(null, t);
        if (!t.errors++) this.emit("error", { id: t.id });
      }
      t.log.push({ tick: this.tick, ...t.cmd, state: states[i] });
    });
  }
  move(t, live) {
    const c = t.cmd,
      delta = rules.speed / STEP,
      x = t.x,
      y = t.y;
    t.angle += clamp(angleDiff(c.aim, t.angle), -rules.turn / STEP, rules.turn / STEP);
    const free = (a, b) =>
      !blocked(a, b, this.map.walls, R, this.rules) &&
      !live.some((o) => o !== t && Math.hypot(a - o.x, b - o.y) < 2 * R);
    if (free(x + c.dx * delta, y)) t.x += c.dx * delta;
    if (free(t.x, y + c.dy * delta)) t.y += c.dy * delta;
    t.vx = (t.x - x) * STEP;
    t.vy = (t.y - y) * STEP;
    if (t.vx || t.vy) t.hull += clamp(angleDiff(Math.atan2(t.vy, t.vx), t.hull), -0.14, 0.14);
  }
  fire(t) {
    if (t.cooldown) t.cooldown--;
    if (t.cmd.fire && !t.cooldown) {
      t.cooldown = rules.reload;
      t.shots++;
      const b = {
        owner: t.id,
        x: t.x,
        y: t.y,
        vx: Math.cos(t.angle) * rules.shotSpeed,
        vy: Math.sin(t.angle) * rules.shotSpeed,
        age: 0,
        bounces: 0,
      };
      this.bullets.push(b);
      this.emit("shot", { id: t.id, x: t.x, y: t.y, angle: t.angle });
    }
  }
  hurt(t, amount, source) {
    if (!t.hp) return;
    const loss = Math.min(t.hp, amount);
    t.hp -= loss;
    if (source) {
      source.damage += loss;
      source.hits++;
    }
    this.emit("hit", { id: t.id, by: source?.id ?? null, x: t.x, y: t.y, loss, hp: t.hp });
    if (!t.hp) {
      if (source) source.kills++;
      this.emit("out", { id: t.id, by: source?.id ?? null, x: t.x, y: t.y });
    }
  }
  fly(b, live) {
    if (++b.age > rules.shotLife) return false;
    const hit = (x, y) => blocked(x, y, this.map.walls, rules.shotRadius, this.rules);
    const x = b.x + b.vx / STEP,
      y = b.y + b.vy / STEP;
    if (hit(x, y)) {
      if (b.bounces++ >= rules.bounces) return false;
      const h = hit(x, b.y),
        v = hit(b.x, y);
      if (h || !v) b.vx *= -1;
      if (v || !h) b.vy *= -1;
      this.emit("bounce", { id: b.owner, x: b.x, y: b.y });
    } else {
      b.x = x;
      b.y = y;
    }
    const target = live.find((t) => t.hp && t.id !== b.owner && dist(t, b) <= R + rules.shotRadius);
    if (!target) return true;
    this.hurt(
      target,
      rules.damage,
      this.tanks.find((t) => t.id === b.owner),
    );
    return false;
  }
  step() {
    if (this.result) return;
    const live = this.tanks.filter((t) => t.hp);
    const s = this.tick / STEP,
      z = this.zone;
    z.active = s >= rules.shrinkAt;
    z.radius = this.initialRadius * clamp((rules.closeAt - s) / (rules.closeAt - rules.shrinkAt), 0, 1);
    if (s === rules.shrinkAt) this.emit("zone");
    if (this.tick % (STEP / rules.decisionHz) === 0) this.decide(live);
    for (const t of live) this.move(t, live);
    for (const t of live) this.fire(t);
    this.bullets = this.bullets.filter((b) => this.fly(b, live));
    if (z.active && this.tick % 30 === 0)
      for (const t of live) if (!z.radius || dist(t, z) > z.radius) this.hurt(t, rules.zoneDps / 2);
    this.tick++;
    const dead = live
      .filter((t) => !t.hp)
      .sort(
        (a, b) => a.kills - b.kills || a.damage - b.damage || a.tie - b.tie || a.id.localeCompare(b.id),
      );
    dead.forEach((t, i) => {
      t.place = live.length - i;
      t.end = this.tick;
    });
    const left = live.filter((t) => t.hp);
    if (left.length <= 1) {
      if (left.length) {
        left[0].place = 1;
        left[0].end = this.tick;
      }
      this.result = this.tanks.slice().sort((a, b) => a.place - b.place);
      this.emit("win", { id: this.result[0].id, tiebreak: !left.length });
    }
  }
  archive(ids) {
    return {
      format: "tank-arena/1",
      seed: this.seed,
      map: this.map,
      rules: this.rules,
      ticks: this.tick,
      players: this.result.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        style: t.style,
        version: t.version ?? "1",
        initial: t.initial,
        place: t.place,
        kills: t.kills,
        damage: t.damage,
        hp: t.hp,
        shots: t.shots,
        hits: t.hits,
        end: t.end,
        errors: t.errors,
      })),
      actions: Object.fromEntries(
        this.tanks.filter((t) => ids.includes(t.id)).map((t) => [t.id, t.log]),
      ),
      events: this.events,
    };
  }
}
