const fs = require("node:fs/promises");
const path = require("node:path");

function summary(data, fallbackTime) {
  if (
    data.format !== "tank-arena/1" ||
    !Number.isSafeInteger(data.seed) ||
    !Array.isArray(data.players) ||
    data.players.length < 2 ||
    !Array.isArray(data.events)
  )
    throw Error("无效战绩");
  const ids = new Set();
  const players = data.players.map(({ id, name, color, place, kills, damage, hits, shots, end }, i) => {
    if (
      typeof id !== "string" ||
      !id ||
      ids.has(id) ||
      place !== i + 1 ||
      typeof name !== "string" ||
      !Number.isSafeInteger(kills) ||
      kills < 0
    )
      throw Error("无效排名");
    ids.add(id);
    return {
      id,
      name,
      color: typeof color === "string" && /^#[a-f\d]{6}$/i.test(color) ? color : "#49f5bd",
      place,
      kills,
      ...(Number.isFinite(damage) && damage >= 0 && { damage }),
      ...(Number.isSafeInteger(shots) &&
        shots >= 0 &&
        Number.isSafeInteger(hits) &&
        hits >= 0 &&
        hits <= shots && { hits, shots }),
      ...(Number.isSafeInteger(end) && end >= 0 && end <= data.ticks && { end }),
    };
  });
  const end = data.events.at(-1);
  if (end?.type !== "win" || end.id !== players[0].id) throw Error("对局未结束");
  const events = data.events
    .filter((e) => e.type === "out" || e.type === "win")
    .map(({ type, id, by }) => ({ type, id, by }));
  const matchId =
    typeof data.matchId === "string" && /^[a-f0-9-]{36}$/.test(data.matchId) ? data.matchId : null;
  const time =
    Number.isSafeInteger(data.time) && data.time > 0 && data.time < 8.64e15 ? data.time : fallbackTime;
  return {
    format: data.format,
    matchId,
    time,
    seed: data.seed,
    ticks: data.ticks,
    hz:
      Number.isFinite(data.rules?.hz ?? data.hz) && (data.rules?.hz ?? data.hz) > 0
        ? (data.rules?.hz ?? data.hz)
        : 60,
    map: { name: String(data.map?.name ?? "") },
    players,
    events,
  };
}

async function saveResult(directory, data) {
  const record = summary(data, Date.now());
  if (!record.matchId) throw Error("缺少对局 ID");
  const dir = path.join(directory, "results");
  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.writeFile(path.join(dir, record.matchId + ".json"), JSON.stringify(record), { flag: "wx" });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
}

async function readResults(directory) {
  const unique = new Map();
  let skipped = 0;
  for (const dir of [path.join(directory, "results"), directory]) {
    const files = await fs.readdir(dir, { withFileTypes: true }).catch((e) => {
      if (e.code === "ENOENT") return [];
      throw e;
    });
    for (const file of files) {
      if (!file.isFile() || !file.name.endsWith(".json")) continue;
      const location = path.join(dir, file.name);
      try {
        const stat = await fs.stat(location);
        if (stat.size > 8 * 1024 * 1024) throw Error("过大");
        const row = summary(JSON.parse(await fs.readFile(location, "utf8")), stat.mtimeMs);
        const key = row.matchId || JSON.stringify([row.seed, row.ticks, row.map, row.players]);
        const prior = unique.get(key);
        if (
          !prior ||
          prior.time > row.time ||
          (prior.time === row.time && prior.players[0].damage == null && row.players[0].damage != null)
        )
          unique.set(key, row);
      } catch {
        skipped++;
      }
    }
  }
  return { matches: [...unique.values()].sort((a, b) => a.time - b.time), skipped };
}
module.exports = { saveResult, readResults };
