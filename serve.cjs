// Optional loopback server for saving directly into the project's storage directory.
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const directory = path.join(__dirname, "storage");
const port = Number(process.env.PORT || 8765);
const server = http.createServer(async (req, res) => {
  const host = "127.0.0.1:" + server.address().port;
  const reply = (code, body, type = "text/plain") => {
    res.writeHead(code, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
    res.end(body);
  };
  try {
    if (req.headers.host !== host) return reply(403, "Forbidden");
    if (req.method === "GET" && ["/", "/arena.html"].includes(req.url)) {
      const html = await fs.readFile(path.join(__dirname, "arena.html"), "utf8");
      return reply(200, html.replace("<html ", "<html data-local-storage "), "text/html");
    }
    if (req.method !== "POST" || req.url !== "/storage") return reply(404, "Not found");
    if (req.headers.origin !== "http://" + host || req.headers["content-type"] !== "application/json")
      return reply(403, "Forbidden");
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 8 * 1024 * 1024) return reply(413, "存档过大");
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    const data = JSON.parse(body.toString("utf8"));
    if (
      data?.format !== "tank-arena/1" ||
      !Number.isSafeInteger(data.seed) ||
      !Array.isArray(data.players) ||
      !Array.isArray(data.events) ||
      !data.actions
    )
      return reply(400, "存档格式错误");
    await fs.mkdir(directory, { recursive: true });
    for (let copy = 0; ; copy++) {
      const name = "tank-" + data.seed + (copy ? "-" + copy : "") + ".json";
      try {
        await fs.writeFile(path.join(directory, name), body, { flag: "wx" });
        return reply(201, name);
      } catch (err) {
        if (err.code !== "EEXIST") throw err;
      }
    }
  } catch (err) {
    if (err instanceof SyntaxError) return reply(400, "JSON 无效");
    console.error(err.message);
    reply(500, "无法写入 storage 目录");
  }
});
server.listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + server.address().port));
