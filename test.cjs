// Run with Node.js 18+. No additional packages required.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");
const read = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");
const { Match, registry, blocked, registerAgent, control, loadStrategy, TankAgent } = new Function(
  ["engine.js", "agent.js", "tactics.js"].map(read).join("\n") +
    "\nreturn {Match,registry,blocked,registerAgent,control,loadStrategy,TankAgent}",
)();
const builtinFiles = [...read("index.html").matchAll(/src="(agents\/[\w.-]+\.js)"/g)].map((m) => m[1]);
const builtins = new Map();
for (const file of builtinFiles) {
  const agent = loadStrategy(read(file));
  assert.equal(file, "agents/" + agent.id + ".js");
  builtins.set(path.resolve(__dirname, file), agent);
}
// Explicit arguments run only the submitted strategy checks, not the full suite.
if (process.argv.length > 2) {
  for (const file of process.argv.slice(2)) {
    const agent = builtins.get(path.resolve(file)) ?? loadStrategy(fs.readFileSync(file, "utf8"));
    const checked = {
      ...agent,
      create(context) {
        const decide = agent.create(context);
        assert.equal(typeof decide, "function");
        return (view) => {
          const action = decide(view);
          for (const key of ["dx", "dy", "aim"]) assert(Number.isFinite(action[key]));
          assert(Math.abs(action.dx) <= 1 && Math.abs(action.dy) <= 1);
          assert.equal(typeof action.fire, "boolean");
          return action;
        };
      },
    };
    for (let map = 0; map < 3; map++) {
      const match = game(
        [checked, ...registry.filter((a) => a !== agent).slice(0, map ? 7 : 1)],
        map,
        12345,
      );
      assert.equal(match.tanks[0].errors, 0, file + " 决策异常，请检查 create 和动作返回值");
    }
    console.log(file, agent.id, "通过三张地图的本地对战测试");
  }
  process.exit(0);
}
assert.throws(() => new TankAgent({ random: Math.random }), /抽象/);
assert.throws(
  () => loadStrategy("registerAgent(class Missing extends TankAgent { static meta={} })"),
  /decide/,
);
assert.throws(
  () =>
    loadStrategy("registerAgent(class Async extends TankAgent { static meta={}; async decide(){} })"),
  /decide/,
);
assert.throws(() => loadStrategy(""));
assert.throws(() => loadStrategy(read("example.js") + "\n" + read("example.js")));
assert.equal(registry.length, builtins.size);
loadStrategy(read("example.js"));
assert.throws(() => loadStrategy(read("example.js")));
assert.equal(registry.length, builtins.size + 1);
assert.throws(() => registerAgent(registry[0]));
const bad = control({ dx: NaN, dy: 10, aim: Infinity, fire: "yes" }, { angle: 0.25 });
assert.deepEqual(bad, { dx: 0, dy: 1, aim: 0.25, fire: false });
// Give every identity the same instructions, positions and opponent.
for (const agent of builtins.values()) {
  for (const key of ["hp", "speed", "turn", "shotSpeed", "reload", "damage", "decisionHz"]) {
    assert.throws(() => registerAgent({ ...agent, id: "override", [key]: 999 }), /统一设定/);
  }
  let calls = 0;
  const scripted = {
    ...agent,
    create: () =>
      function (view) {
        "use strict";
        assert.equal(this, undefined);
        assert(Object.isFrozen(view.rules));
        assert.equal(view.tick, calls++ * 6);
        view.self.hp = 999;
        view.self.cooldown = 0;
        return { dx: 99, dy: 0, aim: 0, fire: true, speed: 999, reload: 0, damage: 999 };
      },
  };
  const dummy = { id: "dummy", create: () => () => ({}) };
  const match = new Match([scripted, dummy], 0, 1);
  const [tank, target] = match.tanks;
  assert.equal(tank.hp, 100);
  // The top lane is clear for the duration of this test.
  Object.assign(tank, { x: 100, y: 60, angle: 0 });
  Object.assign(target, { x: 550, y: 60 });
  for (let tick = 0; tick < 97; tick++) {
    match.step();
    assert.equal(tank.errors, 0);
    if (tick === 0) assert.equal(match.bullets[0].vx, 440);
    if (tick === 59) assert(Math.abs(tank.x - 246) < 1e-8);
  }
  assert.equal(calls, 17);
  assert.equal(tank.hp, 100);
  assert.deepEqual(
    match.events.filter((e) => e.type === "hit").map((e) => e.loss),
    [25, 25],
  );
  assert.equal(target.hp, 50);
  assert.equal(tank.damage, 50);
  assert.deepEqual(
    match.events.filter((e) => e.type === "shot").map((e) => e.tick),
    [0, 48, 96],
  );
  tank.angle = Math.PI / 2;
  tank.cmd = control({ dx: 1, dy: 1, aim: 0 }, tank);
  match.move(tank, match.tanks);
  assert(Math.abs(Math.hypot(tank.vx, tank.vy) - 146) < 1e-8);
  assert(Math.abs(tank.angle - (Math.PI / 2 - Math.PI / 30)) < 1e-8);
}
const durations = [];
function game(players, map, seed) {
  const m = new Match(players, map, seed);
  for (const t of m.tanks) assert(!blocked(t.x, t.y, m.map.walls, m.rules.radius, m.rules));
  for (let i = 0; !m.result && i < 4200; i++) m.step();
  assert(m.result);
  assert.equal(m.result[0].place, 1);
  assert.deepEqual(
    m.result.map((t) => t.place),
    players.map((_, i) => i + 1),
  );
  assert.equal(m.events.at(-1).id, m.result[0].id);
  assert(m.tanks.filter((t) => t.hp).length <= 1);
  for (const t of m.tanks) assert.equal(t.log.length, Math.ceil(t.end / 6));
  return m;
}
for (let map = 0; map < 3; map++) {
  for (let seed = 1; seed <= 8; seed++) {
    const m = game(registry.slice(0, 8), map, seed);
    assert(m.tanks.every((t) => !t.errors));
    durations.push(m.tick / 60);
    const data = m.archive(["viper"]);
    assert.deepEqual(Object.keys(data.actions), ["viper"]);
    assert.equal(data.players.length, 8);
    assert.equal(m.events.filter((e) => e.type === "out").length, m.tanks.filter((t) => !t.hp).length);
  }
}
// Larger rosters must work in preview, live play and the final archive.
for (let map = 0; map < 3; map++) {
  const players = [...builtins.values()];
  const match = game(players, map, 4321);
  assert(match.tanks.every((t) => !t.errors));
  const archive = match.archive(players.map((p) => p.id));
  assert.equal(archive.players.length, players.length);
  assert.equal(Object.keys(archive.actions).length, players.length);
  for (const size of [9, 16, 32, 250]) {
    const roster = Array.from({ length: size }, (_, i) => ({ id: "bot" + i, create: () => () => ({}) }));
    for (const preview of [true, false]) {
      const m = new Match(roster, map, 123, preview);
      const { radius, width, height } = m.rules;
      assert.equal(m.tanks.length, size);
      assert.equal(m.zone.x, width / 2);
      assert.equal(m.zone.y, height / 2);
      for (const [i, t] of m.tanks.entries()) {
        assert(!blocked(t.x, t.y, m.map.walls, radius, m.rules));
        for (const u of m.tanks.slice(0, i)) assert(Math.hypot(t.x - u.x, t.y - u.y) >= 2 * radius);
      }
    }
  }
}
// Regression for the lower-left corner trap in a saved eight-player match.
const cornerMatch = game(registry.slice(0, 8), 0, 3866120059);
const astra = cornerMatch.tanks.find((t) => t.id === "gpt-6-3-astra-high");
const inCorner = astra.log.filter(
  ({ state: { x, y } }) => Math.min(x, 1200 - x) < 80 && Math.min(y, 780 - y) < 80,
);
assert.equal(astra.errors, 0);
assert(inCorner.length < astra.log.length / 3, "Astra spent too long in a corner");
const pair = [registry.find((a) => a.id === "viper"), registry.find((a) => a.id === "rook")];
const run = () => game(pair, 2, 12345).archive(["viper", "rook"]);
assert.deepEqual(run(), run());
const idle = { id: "idle", create: () => () => ({ dx: 0, dy: 0, aim: 0, fire: false }) };
const broken = {
  id: "broken",
  create: () => () => {
    throw Error();
  },
};
const stalled = game([idle, broken], 0, 70);
assert(stalled.tick > 35 * 60);
assert(stalled.events.some((e) => e.type === "error"));
const tie = new Match([idle, { ...idle, id: "other" }], 0, 45);
tie.tick = 65 * 60;
tie.tanks.forEach((t) => {
  t.hp = 10;
});
tie.step();
assert(tie.events.at(-1).tiebreak);
assert.deepEqual(
  tie.result.map((t) => t.place),
  [1, 2],
);
console.log(
  "All checks passed. Duration in s (min / mean / max) =",
  Math.min(...durations),
  durations.reduce((a, b) => a + b, 0) / durations.length,
  Math.max(...durations),
);

const counter = loadStrategy(`registerAgent(class Counter extends TankAgent {
  static meta = {id:"counter",name:"Counter",color:"#66ff55",style:"计数"};
  n=0;
  decide(){ return ++this.n; }
})`);
const first = counter.create({ random: Math.random });
assert.equal(first(), 1);
assert.equal(first(), 2);
assert.equal(counter.create({ random: Math.random })(), 1);
const legacy = loadStrategy(
  'registerAgent({id:"legacy",name:"Legacy",color:"#ff5566",style:"旧版",create(){return ()=>42}})',
);
assert.equal(legacy.create()(), 42);

require("node:test")("历史战绩去重，按时间汇总，区分同场排名和直接淘汰", async (t) => {
  const { readResults, saveResult } = require("./records.cjs");
  const { randomUUID } = require("node:crypto");
  const { tmpdir } = require("node:os");
  const dir = await fs.promises.mkdtemp(path.join(tmpdir(), "tank-results-"));
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true }));
  const { standings, opponents } = new Function(
    "$",
    read("history.js") + "\nreturn {standings,opponents}",
  )(() => ({}));
  const game = (order, time) => ({
    format: "tank-arena/1",
    seed: 123,
    time,
    ticks: 300,
    players: order.map((id, i) => ({ id, name: id, place: i + 1, kills: i ? 0 : 2 })),
    events: [
      ...order.slice(1).map((id) => ({ type: "out", id, by: order[0] })),
      { type: "win", id: order[0] },
    ],
  });
  const first = game(["a", "b", "c"], 1000);
  const next = { ...game(["b", "a", "c"], 2000), matchId: randomUUID() };
  assert.deepEqual((await readResults(dir)).matches, []);
  await saveResult(dir, next);
  await saveResult(dir, next);
  for (const [i, data] of [first, { ...first, actions: { a: [] } }, next, {}].entries()) {
    await fs.promises.writeFile(path.join(dir, i + ".json"), JSON.stringify(data));
  }
  const { matches, skipped } = await readResults(dir);
  assert.equal(skipped, 1);
  assert.deepEqual(
    matches.map((m) => m.time),
    [1000, 2000],
  );
  const board = standings(matches);
  assert.deepEqual(
    board.map((a) => a.rate),
    [0.5, 0.5, 0],
  );
  assert.deepEqual(
    board[0].games.map((g) => g.rate),
    [1, 0.5],
  );
  assert.deepEqual(
    opponents(board[0]).map((r) => [r.name, r.games, r.wins, r.kills, r.deaths]),
    [
      ["c", 2, 2, 1, 0],
      ["b", 2, 1, 1, 1],
    ],
  );

  assert.equal(board[0].avgDamage, null);
  const full = structuredClone(next);
  Object.assign(full.players[0], { hits: 2, shots: 4, damage: 50, end: 300 });
  await fs.promises.writeFile(path.join(dir, "full.json"), JSON.stringify(full));
  const joined = await readResults(dir);
  assert.equal(joined.matches.length, 2);
  const b = standings(joined.matches).find((a) => a.id === "b");
  assert.equal(b.survival, 5);
  assert.equal(b.accuracy, 0.5);
  assert.equal(b.avgDamage, 50);
  assert.equal(b.avgKills, 1);
  assert.equal(b.best, 2);
  assert.equal(b.kd, 2);
  const last = structuredClone(full);
  Object.assign(last.players[0], { hits: 1, shots: 6, damage: 25, kills: 1 });
  last.events[0].by = null;
  const updated = standings([joined.matches[1], { ...last, hz: 60 }]);
  assert.equal(updated[0].accuracy, 0.3);
  assert.equal(updated[0].kd, Infinity);
  assert.equal(updated.find((a) => a.id === "a").deaths, 2);
  assert.equal(opponents(updated[0]).find((r) => r.name === "a").kills, 1);
});
