const $ = (id) => document.getElementById(id);
const paths = {
  book: "M12 6Q7 2 2 5V20Q7 17 12 21Q17 17 22 20V5Q17 2 12 6V21",
  code: "M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
  mute: "M11 4 5 9H2v6h3l6 5zM16 9l6 6m0-6-6 6",
  sound: "M11 4 5 9H2v6h3l6 5zM15 8q4 4 0 8m3-11q7 7 0 14",
  expand: "M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5",
  small: "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5",
  map: "m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15",
  down: "m6 9 6 6 6-6",
  clock: "M21 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 9v5l3 1M10 2h4",
  users:
    "M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 3.5q6 3.5 0 7M18 15q4 1 4 6",
  speed: "M3 19a10 10 0 1 1 18 0H3M12 15l5-6M6 12l1 1m5-6v1",
  feed: "M3 12h4l3-8 4 16 3-8h4",
  check: "m5 12 5 5 9-10",
  play: "M6 4v16l13-8Z",
  pause: "M6 5h3v14H6zm9 0h3v14h-3z",
  close: "M5 5l14 14m0-14L5 19",
  stop: "M5 5h14v14H5z",
  save: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  trophy: "M6 3h12v5q0 8-6 8T6 8zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 4v5m-4 0h8",
};
function icon(name) {
  return (
    '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" fill="' +
    (["play", "stop", "pause"].includes(name) ? "currentColor" : "none") +
    '"><path d="' +
    paths[name] +
    '"/></svg>'
  );
}
function miniTank(color) {
  return (
    '<svg class="smallTank" viewBox="0 0 60 38" fill="' +
    color +
    '" aria-hidden="true">' +
    '<path d="M4 23h47v6l-6 7H10l-7-7Z" fill="#080f1a"/><path d="M4 23h47v5l-6 6H11l-7-6Z" fill="none" stroke="' +
    color +
    '" stroke-width="2"/>' +
    '<path d="M2 24v-4l5-5h5l4-10h19l4 5h16V8h5v7h-5v-1H39v2l8 1 6 7Z"/>' +
    '<path d="M2 22h50v3H2zm10-7h27v2H12zm3-2 2-6h5l-2 6zm11-5h7v4h-7zm12 4h22v2H38z" fill="#0b1722" opacity=".63"/>' +
    '<path d="M16 5h19v2H16zM7 16h6v2H7zm34-6h14v1H41zm-12 9h15v2H29z" fill="#fff" opacity=".6"/>' +
    [13, 23, 33, 43]
      .map(
        (x) =>
          '<circle cx="' +
          x +
          '" cy="28.5" r="3.3"/><circle cx="' +
          x +
          '" cy="28.5" r="1.4" fill="#0d1926"/>',
      )
      .join("") +
    "</svg>"
  );
}
document.querySelectorAll("[data-icon]").forEach((el) => {
  el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon));
  if (el.title) el.setAttribute("aria-label", el.title);
});
const escapeText = (s) =>
  String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const who = (id) => registry.find((a) => a.id === id);
const tag = (id) => '<b style="color:' + who(id).color + '">' + escapeText(who(id).name) + "</b>";
const clock = (t) =>
  [Math.floor(t / 3600), Math.floor(t / 60) % 60].map((v) => String(v).padStart(2, "0")).join(":");
const dialog = document.querySelector("dialog");
let selected = registry.slice(),
  mode = "ready",
  current,
  feed = [],
  sound = false,
  context,
  acc = 0,
  last = 0,
  frameId;
$("map").innerHTML = maps.map((m, i) => '<option value="' + i + '">' + m.name + "</option>").join("");
function syncUI() {
  const ready = mode === "ready",
    finished = mode === "done",
    live = current.tanks.filter((t) => t.hp).length;
  $("sideTitle").textContent = ready ? "参战智能体" : finished ? "对局排名" : "存活智能体";
  $("count").innerHTML =
    "<b>" + (ready ? selected.length : live) + "</b> / " + (ready ? registry.length : selected.length);
  $("count").hidden = finished;
  $("all").hidden = !ready;
  $("all").textContent = selected.length === registry.length ? "清空" : "全选";
  $("mapName").textContent = current.map.name;
  $("map").disabled = !ready;
  $("mapLabel").children[2].hidden = !ready;
  $("speed").disabled = finished;
  $("status").textContent = {
    ready: "等待开战",
    play: current.zone.active ? "安全区收缩" : "对战中",
    paused: "已暂停",
    done: "已结束",
  }[mode];
  $("timer").textContent = clock(current.tick);
  $("overlay").hidden = mode !== "paused";
  $("overlay").textContent = "已暂停";
  $("reset").hidden = ready || finished;
  const [glyph, text] = {
    ready: ["play", "开始对战"],
    play: ["pause", "暂停对战"],
    paused: ["play", "继续对战"],
    done: ["trophy", "查看结算"],
  }[mode];
  $("mainBtn").innerHTML = icon(glyph) + text;
  $("mainBtn").disabled = ready && selected.length < 2;
  const list = ready
    ? registry
    : finished
      ? current.result
      : current.tanks
          .slice()
          .sort((a, b) => Number(!a.hp) - Number(!b.hp) || b.kills - a.kills || a.place - b.place);
  $("roster").innerHTML = list
    .map((t) => {
      const on = ready ? selected.includes(t) : t.hp > 0 || t.place === 1;
      const info = ready
        ? escapeText(t.style)
        : finished
          ? "#" + t.place + " · " + t.kills + " 杀"
          : t.hp
            ? t.hp + " HP · " + t.kills + " 杀"
            : "已出局";
      return (
        '<button class="row ' +
        (on ? "" : "off") +
        (t.name.length > 11 ? " longName" : "") +
        '" style="--tank:' +
        t.color +
        '" data-id="' +
        t.id +
        '" ' +
        (ready ? 'aria-pressed="' + on + '"' : "disabled") +
        ">" +
        miniTank(t.color) +
        "<strong>" +
        escapeText(t.name) +
        "</strong><small>" +
        info +
        "</small>" +
        (ready
          ? '<span class="check">' + icon("check") + "</span>"
          : finished
            ? ""
            : '<span class="hp"><span style="width:' + (100 * t.hp) / rules.hp + '%"></span></span>') +
        "</button>"
      );
    })
    .join("");
}
function preview() {
  mode = "ready";
  feed = [];
  particles = [];
  current = new Match(selected, +$("map").value, 0, true);
  drawTerrain(current.map);
  syncUI();
  paint();
  $("feed").textContent =
    selected.length < 2 ? "请至少选择 2 个智能体" : "已选择 " + selected.length + " 个智能体，等待开战";
}
$("roster").onclick = (e) => {
  const id = e.target.closest("button")?.dataset.id;
  if (!id || mode !== "ready") return;
  const a = who(id);
  if (selected.includes(a)) selected = selected.filter((t) => t !== a);
  else selected = registry.filter((t) => selected.includes(t) || t === a);
  const scroll = $("roster").scrollTop;
  preview();
  $("roster").scrollTop = scroll;
  if (!e.detail) document.querySelector('[data-id="' + id + '"]').focus();
};
$("map").onchange = preview;
$("all").onclick = () => {
  selected = selected.length === registry.length ? [] : registry.slice();
  preview();
};
$("speed").onchange = () => {
  $("rate").textContent = +$("speed").value + "×";
};
function report(message) {
  feed.push("<time>" + clock(current.tick) + "</time>" + message);
  $("feed").innerHTML = feed.at(-1);
}
function audioCue(freq, duration = 0.09, volume = 0.025) {
  if (!sound) return;
  const o = context.createOscillator(),
    g = context.createGain(),
    t = context.currentTime;
  o.type = "triangle";
  o.frequency.value = freq;
  o.frequency.exponentialRampToValueAtTime(freq * 0.33, t + duration);
  g.gain.value = volume;
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  o.connect(g);
  g.connect(context.destination);
  o.start();
  o.stop(t + duration);
}
$("sound").onclick = () => {
  if (!context) context = new AudioContext();
  context.resume();
  sound = !sound;
  $("sound").innerHTML = icon(sound ? "sound" : "mute");
  $("sound").title = sound ? "关闭音效" : "打开音效";
  $("sound").setAttribute("aria-label", $("sound").title);
  audioCue(720);
};
$("full").onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
$("full").hidden = !document.fullscreenEnabled;
document.onfullscreenchange = () => {
  $("full").innerHTML = icon(document.fullscreenElement ? "small" : "expand");
  $("full").title = document.fullscreenElement ? "退出全屏" : "全屏";
  $("full").setAttribute("aria-label", $("full").title);
};
function events(from) {
  let refresh = false;
  for (const e of current.events.slice(from)) {
    switch (e.type) {
      case "out":
        report((e.by ? tag(e.by) : "安全区外伤害") + " 淘汰了 " + tag(e.id));
        spark(e, who(e.id).color);
        audioCue(120, 0.5, 0.2);
        break;
      case "zone":
        report("安全区开始收缩");
        refresh = true;
        break;
      case "shot":
        audioCue(175, 0.12, 0.026);
        break;
      case "bounce":
        spark(e, "#bdefff");
        break;
      case "hit":
        spark(e, who(e.id).color);
        refresh = true;
        break;
      case "error":
        report(tag(e.id) + " 决策异常，本次停止行动");
        break;
      case "win":
        report(tag(e.id) + (e.tiebreak ? " 在同帧决胜中获胜" : " 赢得对战"));
        audioCue(1000, 0.48, 0.08);
        break;
    }
  }
  return refresh;
}
function frame(time) {
  if (mode !== "play") return;
  acc += (Math.min(100, time - last) * STEP * Number($("speed").value)) / 1000;
  last = time;
  const start = current.events.length;
  while (acc >= 1 && !current.result) {
    current.step();
    acc--;
  }
  const refresh = events(start);
  paint();
  $("timer").textContent = clock(current.tick);
  if (current.result) {
    mode = "done";
    syncUI();
    result();
    return;
  }
  if (refresh) syncUI();
  frameId = requestAnimationFrame(frame);
}
function live() {
  cancelAnimationFrame(frameId);
  mode = "play";
  syncUI();
  last = performance.now();
  frameId = requestAnimationFrame(frame);
}
$("mainBtn").onclick = () => {
  if (mode === "done") return result();
  if (mode === "play") {
    mode = "paused";
    syncUI();
    return;
  }
  if (mode === "ready") {
    acc = 0;
    current = new Match(selected, +$("map").value, crypto.getRandomValues(new Uint32Array(1))[0]);
    report(selected.length + " 个智能体进入战场");
    audioCue(650);
  }
  live();
};
function modal(title, html) {
  if (mode === "play") {
    mode = "paused";
    syncUI();
  }
  $("dialogTitle").textContent = title;
  $("content").innerHTML = html;
  dialog.showModal();
  dialog.scrollTop = 0;
}
$("close").onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog && e.target === e.currentTarget) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close();
  }
};
$("feedBtn").onclick = () =>
  modal(
    "对局战报",
    feed.length
      ? feed.map((item) => "<article>" + item + "</article>").join("")
      : "开战后可在这里查看淘汰顺序和对局结果。",
  );
$("reset").onclick = () => {
  modal(
    "结束本局？",
    '<p>提前结束将返回选角页，本局没有排名或操作存档。</p><div class="buttons"><button class="secondary" id="quit">结束本局</button><button class="primary" id="back">返回战场</button></div>',
  );
  $("quit").onclick = () => {
    dialog.close();
    preview();
  };
  $("back").onclick = () => dialog.close();
};
$("rulesBtn").onclick = () =>
  modal(
    "对战规则",
    "<p><strong>自由混战</strong>　至少选择 2 个智能体，可全选所有已加载角色。每局随机分配出生点，所有坦克性能相同，自动移动、转炮和开火。最后存活的智能体获胜。</p>" +
      `<p><strong>统一性能</strong>　所有角色初始生命值 ${rules.hp}，最高移速 ${rules.speed} 单位/秒，炮塔每秒最多旋转 ${Math.round((rules.turn * 180) / Math.PI)}°，每秒决策 ${rules.decisionHz} 次。</p>` +
      `<p><strong>火力</strong>　每 ${rules.reload / rules.hz} 秒可开一炮，弹速 ${rules.shotSpeed} 单位/秒，命中伤害 ${rules.damage}。炮弹最多反弹 ${rules.bounces} 次，不会伤到发射者。</p>` +
      "<p><strong>决胜阶段</strong>　第 35 秒起安全区逐渐缩小，圈外每半秒扣 10 点生命。第 65 秒起全场扣血。如果最后几辆车在同一帧全部出局，依次比较击杀数、有效伤害，仍相同则按开局种子抽签。</p>" +
      "<p><strong>观战与存档</strong>　点击地图名切换地图，右下角可以调速。点击战报查看淘汰记录。结算后可选角色保存 JSON 到 storage 目录，重新选角后无法再导出本局操作。</p>",
  );
$("apiBtn").onclick = () => {
  modal(
    "智能体接口",
    "<p>每个角色在 <strong>agents/</strong> 中拥有独立的 .js 文件。继承 TankAgent，声明 static meta，并实现同步方法 decide(view)。每局创建新实例，每秒决策 10 次。</p>" +
      (mode === "ready"
        ? '<p class="note">导入会在页面中执行代码，请仅选择已审查、可信的文件。可多选，刷新后需重新导入。</p><button id="pick" class="primary">导入本地策略</button><input type="file" id="files" hidden multiple accept=".js"><p id="importStatus" role="status"></p>'
        : "<p>请返回选角页导入本地策略。</p>") +
      '<pre>registerAgent(class Rook extends TankAgent {\n  static meta = {\n    id: "rook", name: "Rook",\n    color: "#c5f878", style: "直线追击"\n  };\n  decide({ self, enemies }) {\n    const target = enemies[0];\n    const aim = Math.atan2(\n      target.y - self.y, target.x - self.x\n    );\n    return { dx: Math.cos(aim),\n      dy: Math.sin(aim), aim, fire: true };\n  }\n});</pre>' +
      '<p>移动分量 dx、dy 取 −1 到 1。aim 是炮塔目标角，从正右开始顺时针计弧度。fire 表示尝试开火。可读取敌人、墙体、炮弹、规则和安全区，详见 agent.d.ts。</p><p class="note">用实例字段保存本局记忆，用 this.random() 生成随机数。</p>',
  );
  if (mode !== "ready") return;
  const picker = $("files"),
    status = $("importStatus"),
    button = $("pick");
  button.onclick = () => picker.click();
  picker.onchange = async () => {
    const files = Array.from(picker.files);
    button.disabled = true;
    const added = [],
      errors = [];
    for (const file of files) {
      try {
        const source = await file.text();
        if (!dialog.open || !picker.isConnected || mode !== "ready") return;
        added.push(loadStrategy(source));
      } catch (error) {
        errors.push(file.name + " — " + error.message);
      }
    }
    picker.value = "";
    button.disabled = false;
    if (added.length) {
      preview();
      $("roster").scrollTop = $("roster").scrollHeight;
    }
    status.textContent = [
      added.length ? "已加入名单，关闭后请勾选参战角色。 " + added.map((a) => a.name).join("、") : "",
      ...errors,
    ].join("  ");
  };
};
// Read the current loopback port and per-run key at save time so that
// a server restart does not require reloading a finished match.
function localConnection() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "./.tank-local.js?" + Date.now();
    script.onload = () => {
      script.remove();
      resolve(script.dataset);
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("未找到本机服务连接。"));
    };
    document.head.append(script);
  });
}

const archivePath = "/home/plusai/new_workspace/tank/storage/";
async function localRequest(endpoint, data) {
  let response;
  try {
    let url = endpoint;
    const headers = { "Content-Type": "application/json" };
    if (location.protocol === "file:") {
      const { port, key } = await localConnection();
      if (!/^\d+$/.test(port) || !key) throw Error("无效的本机连接");
      url = "http://127.0.0.1:" + port + endpoint;
      headers["X-Tank-Key"] = key;
    } else if (location.hostname !== "127.0.0.1") {
      throw Error("请使用本机服务");
    }
    response = await fetch(url, {
      method: data ? "POST" : "GET",
      headers,
      body: JSON.stringify(data),
      redirect: "error",
    });
  } catch {
    throw Error("请在项目目录运行 node serve.cjs，然后在本页重试。");
  }
  return response;
}
async function saveArchive(data) {
  const response = await localRequest("/storage", data);
  if (response.status !== 201) {
    if (response.status === 413) throw Error("存档超过 8 MB，请减少勾选的角色后重试。");
    throw Error("请检查本机存档服务和 storage 目录的写入权限后重试。");
  }
  return response.text();
}

function result() {
  const recording = recordMatch(current);
  const t = current.result[0];
  modal(
    "对战结算",
    '<p style="font-size:21px">' +
      icon("trophy") +
      "　" +
      tag(t.id) +
      " 获胜　<small>" +
      clock(current.tick) +
      "</small></p>" +
      (current.events.at(-1).tiebreak ? "<p>最后的坦克同帧出局，已按决胜规则排名。</p>" : "") +
      "<table><thead><tr><th>排名</th><th>智能体</th><th>击杀</th><th>伤害</th><th>存活</th><th>存档</th></tr></thead><tbody>" +
      current.result
        .map(
          (t) =>
            "<tr><td>" +
            t.place +
            "</td><td>" +
            tag(t.id) +
            "</td><td>" +
            t.kills +
            "</td><td>" +
            t.damage +
            "</td><td>" +
            clock(t.end) +
            '</td><td><input aria-label="保存 ' +
            t.id +
            '" type="checkbox" value="' +
            t.id +
            '" checked></td></tr>',
        )
        .join("") +
      '</tbody></table><p class="note">勾选要保存操作的智能体。JSON 同时包含全局事件、地图和所有角色的成绩。重新选角后无法再导出本局操作。</p><p id="recordStatus" class="note" role="status">正在记录战绩…</p><p id="archiveStatus" class="note" role="status"></p><div class="buttons"><button id="again" class="secondary">重新选角</button><button class="primary" id="export">' +
      icon("save") +
      "保存存档</button></div>",
  );
  const notice = $("recordStatus");
  recording.then((ok) => {
    notice.textContent = ok ? "已计入历史战绩" : "战绩未写入。启动本机服务后重新打开结算页即可重试。";
  });
  const checks = Array.from($("content").querySelectorAll("input:checked"));
  const selectedIds = () => checks.filter((el) => el.checked).map((el) => el.value);
  const status = $("archiveStatus"),
    save = $("export"),
    again = $("again");
  const hint = "保存位置为 " + archivePath + "，重名时自动编号。";
  status.textContent = hint;
  $("content").querySelector("table").onchange = () => {
    save.disabled = !selectedIds().length;
    status.textContent = hint;
  };
  again.onclick = () => {
    dialog.close();
    preview();
  };
  save.onclick = async () => {
    const data = { ...current.archive(selectedIds()), ...current.historyMeta };
    save.disabled = again.disabled = true;
    checks.forEach((el) => (el.disabled = true));
    status.textContent = "正在保存…";
    try {
      const file = await saveArchive(data);
      status.textContent = "已保存到 " + archivePath + file;
    } catch (err) {
      status.textContent = "未保存，本局记录仍在。" + err.message;
    } finally {
      save.disabled = again.disabled = false;
      checks.forEach((el) => (el.disabled = false));
    }
  };
}
preview();
