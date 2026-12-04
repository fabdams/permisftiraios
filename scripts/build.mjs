import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import QRCode from "qrcode";

const packageData = JSON.parse(await readFile("package.json", "utf8"));
const release = packageData.version;
const output = "dist";
const publicationUrl = "https://fabdams.github.io/permisftiraios/";

await rm(output, { force: true, recursive: true });
await mkdir(output, { recursive: true });
await cp("public", output, { recursive: true });

const { outputFiles } = await build({
  entryPoints: ["src/app.js"],
  bundle: true,
  minify: true,
  write: false,
  target: ["safari16.4", "chrome110"],
  define: { __VERSION__: JSON.stringify(release) },
  legalComments: "linked",
  outfile: "app.js",
});
const javascript = outputFiles.find(file => file.path.endsWith("app.js"));
const license = outputFiles.find(file => file.path.endsWith("app.js.LEGAL.txt"));
const bundleHash = createHash("sha256").update(javascript.contents).digest("hex").slice(0, 12);
const bundleName = "app-" + bundleHash + ".js";
const script = javascript.text.replace("app.js.LEGAL.txt", bundleName + ".LEGAL.txt");
await writeFile(join(output, bundleName), script);
if (license) await writeFile(join(output, bundleName + ".LEGAL.txt"), license.contents);

const html = (await readFile("public/index.html", "utf8")).replace("__APP_BUNDLE__", bundleName);
await writeFile(join(output, "index.html"), html);
await writeFile(join(output, ".nojekyll"), "");
await QRCode.toFile(join(output, "qr-installation.png"), publicationUrl, { width: 1200, margin: 4, errorCorrectionLevel: "M" });

const core = [
  "index.html", "manifest.webmanifest", "styles.css", bundleName,
  ...(await readdir(join(output, "assets"))).map(file => "assets/" + file),
];
const worker = await readFile("src/service-worker.js", "utf8");
const revision = createHash("sha256").update(worker);
for (const file of core) revision.update(file).update(await readFile(join(output, file)));
const buildId = release + "-" + revision.digest("hex").slice(0, 12);
await writeFile(join(output, "service-worker.js"), worker
  .replace("__BUILD_ID__", JSON.stringify(buildId))
  .replace("__ASSETS__", JSON.stringify(core)));
await writeFile(join(output, "version.json"), JSON.stringify({ version: release, build: buildId }) + "\n");
console.log("Application FTIRA " + buildId + " construite dans " + output + ".");
