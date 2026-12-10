// Screenshots of every screen at phone and desktop width (design review and demo assets), plus the email as it is written.
import { mkdirSync, copyFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { startServer } from "../kit/tools/serve.mjs";
import { shot, freshProfile } from "../kit/tools/browse.mjs";

const out = new URL("../demo/screenshots/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const profile = freshProfile();
const server = await startServer(4200);
const base = "http://127.0.0.1:4200/index.html";
const frame = (url, w, h) => `http://127.0.0.1:4200/kit/tools/device.html?w=${w}&h=${h}&src=${encodeURIComponent(url)}`;
const views = [
  { name: "01-inicio", url: base },
  { name: "02-revisar", url: `${base}?sample` },
  { name: "03-lista-maestra", url: `${base}?sample&tab=maestra` },
  { name: "04-cambios", url: `${base}?sample&tab=cambios` },
  { name: "05-columnas", url: `${base}?mapping` },
];
const sizes = [{ tag: "desktop", width: 1280, height: 1000, scale: 1 }, { tag: "mobile", width: 390, height: 844, scale: 2 }];
for (const v of views) for (const s of sizes) {
  const mobile = s.tag === "mobile";
  await shot({ url: mobile ? frame(v.url, s.width, s.height) : v.url, outFile: join(out, `${v.name}-${s.tag}.png`), width: mobile ? 500 : s.width, height: s.height, scale: s.scale, profile });
  console.log("shot", `${v.name}-${s.tag}.png`);
}

(await server)?.close?.();
