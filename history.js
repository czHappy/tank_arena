// Keep operation logs optional. Only final standings and elimination events go into history.
function recordMatch(match) {
  if (match.recording) return match.recording;
  match.historyMeta ??= { matchId: crypto.randomUUID(), time: Date.now() };
  const data = match.archive([]);
  const record = {
    ...match.historyMeta,
    format: data.format,
    seed: data.seed,
    ticks: data.ticks,
    hz: data.rules.hz,
    map: { name: data.map.name },
    players: data.players.map(({ id, name, color, place, kills, damage, hits, shots, end }) => ({
      id,
      name,
      color,
      place,
      kills,
      damage,
      hits,
      shots,
      end,
    })),
    events: data.events.filter((e) => e.type === "out" || e.type === "win"),
  };
  match.recording = localRequest("/history", record)
    .then((r) => r.status === 201)
    .catch(() => false);
  match.recording.then((ok) => {
    if (!ok) match.recording = null;
  });
  return match.recording;
}

function standings(matches) {
  const agents = new Map();
  for (const match of matches) {
    const dead = new Set(match.events.filter((e) => e.type === "out").map((e) => e.id));
    for (const p of match.players) {
      const a = agents.get(p.id) ?? {
        id: p.id,
        wins: 0,
        kills: 0,
        games: [],
        deaths: 0,
        best: 0,
        places: 0,
        damage: 0,
        damageGames: 0,
        hits: 0,
        shots: 0,
        shotGames: 0,
        seconds: 0,
        timeGames: 0,
      };
      a.name = p.name;
      a.color = p.color;
      a.wins += Number(p.place === 1);
      a.kills += p.kills;
      a.deaths += Number(dead.has(p.id));
      a.best = Math.max(a.best, p.kills);
      a.places += p.place;
      if (p.damage != null) {
        a.damage += p.damage;
        a.damageGames++;
      }
      if (p.shots != null) {
        a.shots += p.shots;
        a.hits += p.hits;
        a.shotGames++;
      }
      const seconds = p.end == null ? null : p.end / match.hz;
      if (seconds != null) {
        a.seconds += seconds;
        a.timeGames++;
      }
      a.games.push({
        match,
        place: p.place,
        kills: p.kills,
        damage: p.damage,
        accuracy: p.shots ? p.hits / p.shots : null,
        seconds,
        rate: a.wins / (a.games.length + 1),
      });
      a.rate = a.wins / a.games.length;
      agents.set(p.id, a);
    }
  }
  for (const a of agents.values()) {
    a.avgKills = a.kills / a.games.length;
    a.avgPlace = a.places / a.games.length;
    a.kd = a.deaths ? a.kills / a.deaths : a.kills ? Infinity : null;
    a.avgDamage = a.damageGames ? a.damage / a.damageGames : null;
    a.accuracy = a.shots ? a.hits / a.shots : null;
    a.survival = a.timeGames ? a.seconds / a.timeGames : null;
  }
  return [...agents.values()].sort(
    (a, b) =>
      b.rate - a.rate ||
      b.games.length - a.games.length ||
      b.kills - a.kills ||
      a.id.localeCompare(b.id),
  );
}

function opponents(agent) {
  const rivals = new Map();
  for (const { match, place } of agent.games) {
    for (const p of match.players) {
      if (p.id === agent.id) continue;
      const r = rivals.get(p.id) ?? { games: 0, wins: 0, kills: 0, deaths: 0 };
      r.name = p.name;
      r.color = p.color;
      r.games++;
      if (place < p.place) r.wins++;
      rivals.set(p.id, r);
    }
    for (const e of match.events) {
      if (e.type !== "out" || e.by === e.id) continue;
      if (e.by === agent.id && rivals.has(e.id)) rivals.get(e.id).kills++;
      if (e.id === agent.id && rivals.has(e.by)) rivals.get(e.by).deaths++;
    }
  }
  return [...rivals.values()].sort((a, b) => b.games - a.games || b.wins - a.wins);
}

const percent = (n) => (n * 100).toFixed(1) + "%";
function historyLabel(a) {
  return `<b style="color:${a.color}">${escapeText(a.name)}</b>`;
}
const rankings = {
  rate: "胜率",
  kills: "总杀敌",
  avgKills: "场均杀敌",
  best: "单局最高",
  kd: "击杀死亡比",
  avgDamage: "场均伤害",
  accuracy: "命中率",
  survival: "平均存活",
  avgPlace: "平均排名",
};
function stat(a, key) {
  const n = a[key];
  if (n == null) return "—";
  if (n === Infinity) return "∞";
  if (key === "rate" || key === "accuracy") return percent(n);
  if (key === "survival") return n.toFixed(1) + " 秒";
  if (key === "kills" || key === "best") return n;
  return n.toFixed(key === "avgDamage" ? 1 : 2);
}
function showBoard(data, sort = "rate") {
  const agents = standings(data.matches);
  if (sort !== "rate")
    agents.sort((a, b) => {
      if (a[sort] == null || b[sort] == null) return Number(a[sort] == null) - Number(b[sort] == null);
      return (sort === "avgPlace" ? 1 : -1) * (a[sort] - b[sort]);
    });
  const extra = sort === "rate" || sort === "kills" ? "avgKills" : sort;
  const rows = agents
    .map(
      (a, i) => `<tr>
  <td>${i + 1}</td><td><button data-agent="${i}">${historyLabel(a)}</button></td>
  <td>${a.games.length}</td><td class="wideStat">${a.wins}</td><td>${a.kills}</td>
  <td class="${sort === extra ? "" : "wideStat"}">${stat(a, extra)}</td>
  <td><strong>${percent(a.rate)}</strong><div class="rateBar"><div style="width:${a.rate * 100}%"></div></div></td><td>›</td></tr>`,
    )
    .join("");
  modal(
    "历史战绩 · 排行榜",
    `<div class="history">
  <div class="historyTop"><strong>${data.matches.length} 局 · ${agents.length} 个智能体</strong>
  <select id="rankMetric" aria-label="排行指标">${Object.entries(rankings)
    .map(([key, name]) => `<option value="${key}" ${sort === key ? "selected" : ""}>${name}榜</option>`)
    .join("")}</select></div>
  ${
    rows
      ? `<table class="standings"><thead><tr><th>#</th><th>智能体</th><th>参赛</th><th class="wideStat">夺冠</th><th>总杀敌</th><th class="${sort === extra ? "" : "wideStat"}">${rankings[extra]}</th><th>胜率</th><th></th></tr></thead><tbody>${rows}</tbody></table>
  <p class="note">点击智能体查看曲线和对手战绩。胜率为夺冠次数 ÷ 参赛局数。缺少数据时显示「—」。</p>`
      : "<p>暂无战绩。完成一局后，成绩会自动加入排行榜。</p>"
  }
  ${data.skipped ? `<p>已跳过 ${data.skipped} 份无法读取的记录。</p>` : ""}</div>`,
  );
  $("rankMetric").onchange = (e) => showBoard(data, e.target.value);
  document
    .querySelectorAll(".standings tbody tr")
    .forEach((row, i) => (row.onclick = () => showAgent(agents[i], data, sort)));
}

function showAgent(a, data, sort) {
  const metrics = [
    ["参赛", a.games.length],
    ["夺冠", a.wins],
    ["胜率", percent(a.rate)],
    ["平均排名", stat(a, "avgPlace")],
    ["总杀敌", a.kills],
    ["场均杀敌", stat(a, "avgKills")],
    ["单局最高", a.best],
    ["死亡次数", a.deaths],
    ["击杀死亡比", stat(a, "kd")],
    ["场均伤害", stat(a, "avgDamage")],
    ["命中率", stat(a, "accuracy")],
    ["平均存活", stat(a, "survival")],
  ];
  const rows = opponents(a)
    .map(
      (r) =>
        `<tr><td>${historyLabel(r)}</td><td>${r.games}</td><td>${r.wins} / ${r.games - r.wins}</td><td>${percent(r.wins / r.games)}</td><td>${r.kills} / ${r.deaths}</td></tr>`,
    )
    .join("");
  modal(
    "智能体战绩",
    `<div class="history">
    <div class="historyTop"><button id="returnBoard">‹ 返回榜单</button>${historyLabel(a)}</div>
    <div class="summary">${metrics.map(([name, value]) => `<div>${name}<strong>${value}</strong></div>`).join("")}</div>
    <p class="note">命中 / 开火　${a.shotGames ? a.hits + " / " + a.shots : "—"}　·　死亡包含缩圈出局。
${Math.min(a.timeGames, a.damageGames, a.shotGames) < a.games.length ? "部分旧记录缺少数据，统计仅使用有对应记录的场次。" : ""}</p>
    <div class="historyTop"><strong>战绩走势</strong><select id="metric" aria-label="曲线指标"><option>累计胜率</option><option>每局排名</option><option>每局杀敌</option><option>每局伤害</option><option>每局命中率</option><option>存活秒数</option></select></div>
    <div id="chart"></div><div id="pointInfo" class="note" aria-live="polite"></div>
    <div class="historyTop"><strong>对手战绩</strong></div>
    <p class="note">同场排名靠前算胜。淘汰数据只计算双方直接交火的结果。</p>
    <table class="rivals"><thead><tr><th>对手</th><th>同场</th><th>胜 / 负</th><th>胜率</th><th>淘汰 / 被淘汰</th></tr></thead><tbody>${rows}</tbody></table></div>`,
  );
  $("returnBoard").onclick = () => showBoard(data, sort);
  $("metric").onchange = () => drawTrend(a.games, $("metric").selectedIndex);
  $("metric").onchange();
}

function drawTrend(games, metric) {
  const chart = $("chart"),
    width = chart.clientWidth,
    left = 44,
    right = width - 15,
    top = 15,
    h = 130;
  const values = games.map((g) => [g.rate, g.place, g.kills, g.damage, g.accuracy, g.seconds][metric]);
  const ratio = metric === 0 || metric === 4;
  if (values.every((v) => v == null)) {
    chart.innerHTML = '<p class="emptyTrend">暂无该指标的数据</p>';
    $("pointInfo").textContent = "";
    return;
  }
  const max = ratio ? 1 : Math.ceil(values.reduce((v, n) => Math.max(v, n ?? 0), 2));
  const x = (i) =>
    games.length === 1 ? (left + right) / 2 : left + (i * (right - left)) / (games.length - 1);
  const y = (v) => top + h * (metric === 1 ? (v - 1) / (max - 1) : 1 - v / max);
  const grid = ratio
    ? [0, 0.25, 0.5, 0.75, 1]
    : [
        ...new Set(
          Array.from({ length: 5 }, (_, i) =>
            Math.round((metric === 1 ? 1 : 0) + ((max - (metric === 1 ? 1 : 0)) * i) / 4),
          ),
        ),
      ];
  const line = values
    .map((v, i) => (v == null ? "" : (values[i - 1] == null ? "M" : "L") + x(i) + "," + y(v)))
    .join(" ");
  chart.innerHTML = `<svg tabindex="0" role="slider" aria-label="选择对局" aria-valuemin="1" aria-valuemax="${games.length}" viewBox="0 0 ${width} 177">
    ${grid.map((v) => `<path d="M${left} ${y(v)}H${right}" stroke="#283849"/><text x="34" y="${y(v) + 4}" text-anchor="end">${ratio ? 100 * v + "%" : v}</text>`).join("")}
    <path d="${line}" fill="none" stroke="var(--mint)" stroke-width="2.5" stroke-linejoin="round"/>
    ${values.map((v, i) => (v == null || (values.length >= 60 && (values[i - 1] != null || values[i + 1] != null)) ? "" : `<circle cx="${x(i)}" cy="${y(v)}" r="3" fill="var(--mint)"/>`)).join("")}
    <text x="${left}" y="167">第 1 局</text>${games.length > 1 ? `<text x="${right}" y="167" text-anchor="end">第 ${games.length} 局</text>` : ""}
    <path id="guide" stroke="#afffe5" stroke-dasharray="3 3"/><circle id="marker" r="5" stroke="white" stroke-width="2" fill="#149674"/>
    </svg>`;
  const svg = chart.firstChild;
  let index = games.length - 1;
  function selectGame(i) {
    index = Math.max(0, Math.min(games.length - 1, i));
    const g = games[index];
    $("guide").setAttribute("d", `M${x(index)} ${top}v${h}`);
    $("marker").setAttribute("cx", x(index));
    $("marker").style.display = values[index] == null ? "none" : "";
    if (values[index] != null) $("marker").setAttribute("cy", y(values[index]));
    const info = `第 ${index + 1} 局 · ${new Date(g.match.time).toLocaleString("zh-CN")} · ${g.match.map.name} · 排名 ${g.place}/${g.match.players.length} · ${g.kills} 杀敌 · 累计胜率 ${percent(g.rate)} · 伤害 ${g.damage ?? "—"} · 命中率 ${stat(g, "accuracy")} · 存活 ${stat({ survival: g.seconds }, "survival")}`;
    $("pointInfo").textContent = info;
    svg.setAttribute("aria-valuenow", index + 1);
    svg.setAttribute("aria-valuetext", info);
  }
  svg.onpointermove = svg.onpointerdown = (e) => {
    const box = svg.getBoundingClientRect();
    selectGame(
      Math.round(
        ((((e.clientX - box.left) * width) / box.width - left) / (right - left)) * (games.length - 1),
      ),
    );
  };
  svg.onkeydown = (e) => {
    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      selectGame(index + (e.key === "ArrowLeft" ? -1 : 1));
    }
  };
  selectGame(index);
}

$("historyBtn").onclick = async () => {
  modal("历史战绩", '<p id="readingHistory">正在读取战绩…</p>');
  const notice = $("readingHistory");
  try {
    if (current?.recording) await current.recording;
    const response = await localRequest("/history");
    if (!response.ok) throw Error("无法读取战绩，请检查本机服务。");
    const data = await response.json();
    if (dialog.open && notice.isConnected) showBoard(data);
  } catch (e) {
    notice.textContent = e.message;
  }
};
