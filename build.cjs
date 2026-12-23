// Collect all trusted local agents. Keep the preview order of the built-in roster.
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, file), "utf8");
const index = read("index.html");
const builtins = [...index.matchAll(/<script src="agents\/([\w.-]+\.js)"><\/script>/g)].map((m) => m[1]);
const extras = fs
  .readdirSync(path.join(__dirname, "agents"), { withFileTypes: true })
  .filter((f) => f.isFile() && f.name.endsWith(".js") && !builtins.includes(f.name))
  .map((f) => f.name)
  .sort();
const files = [...builtins, ...extras];
const embedded = files.map((name) => [name, read(path.join("agents", name))]);
const bundle = JSON.stringify(embedded).replaceAll("<", "\\u003c");
const html = index
  .replace(/^\s*<script src="agents\/[\w.-]+\.js"><\/script>/gm, "")
  .replace(
    /<link rel="stylesheet" href="style.css"\s*\/?>/,
    () => "<style>" + read("style.css") + "</style>",
  )
  .replace(/<script src="([\w./-]+\.js)"><\/script>/g, (_, file) => {
    const extra =
      file === "tactics.js"
        ? `
      const loadErrors = [];
      for (const [name, source] of ${bundle}) {
        try { loadStrategy(source); }
        catch (e) { loadErrors.push(name + " — " + e.message); }
      }
      if (loadErrors.length) alert(loadErrors.join("\\n"));
    `
        : "";
    return "<script>" + read(file) + extra + "</script>";
  });
fs.writeFileSync(path.join(__dirname, "arena.html"), html);
console.log("arena.html 已生成，角色文件数", files.length);
