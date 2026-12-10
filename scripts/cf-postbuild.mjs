// Runs after the Cloudflare static export (`pnpm build:cf`).
//
// 1. <Analytics /> from @vercel/analytics loads /_vercel/insights/script.js,
//    which only Vercel serves. An empty script makes it a silent no-op on
//    Cloudflare instead of a 404 on every page view.
// 2. The export ships images unoptimized (no paid image service on Workers),
//    which made the home page about 4.6 MB of images against 0.7 MB on Vercel.
//    Each exported image is resized and re-encoded in place, same name and
//    format, so the HTML stays as Next wrote it. A file is only replaced when
//    the result is smaller.
import { createRequire } from "node:module";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

mkdirSync("out/_vercel/insights", { recursive: true });
writeFileSync(
  "out/_vercel/insights/script.js",
  "// Vercel Analytics is not available on Cloudflare.\n",
);
console.log("cf-postbuild: wrote no-op out/_vercel/insights/script.js");

// sharp ships with Next.js; resolve it through next so no new dependency
// (and no lockfile change) is needed.
const requireFromNext = createRequire(createRequire(import.meta.url).resolve("next/package.json"));
const sharp = requireFromNext("sharp");

// Logos render at 80 to 128 px; photos at most about 850 px wide (2x covers retina).
const MAX_WIDTH_LOGO = 320;
const MAX_WIDTH_PHOTO = 1600;
// Social preview image: crawlers fetch it directly, keep it byte for byte.
const SKIP = new Set(["out/images/doctora/og-image.webp"]);

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

let before = 0;
let after = 0;
for (const path of walk("out")) {
  const ext = extname(path).toLowerCase();
  if (![".jpg", ".jpeg", ".png", ".webp"].includes(ext) || SKIP.has(path)) continue;
  const input = readFileSync(path);
  const maxWidth = path.startsWith("out/logos/") ? MAX_WIDTH_LOGO : MAX_WIDTH_PHOTO;
  let pipeline = sharp(input).rotate().resize({ width: maxWidth, withoutEnlargement: true });
  if (ext === ".png") pipeline = pipeline.png({ compressionLevel: 9, palette: true, quality: 90 });
  else if (ext === ".webp") pipeline = pipeline.webp({ quality: 78 });
  else pipeline = pipeline.jpeg({ quality: 76, mozjpeg: true });
  const output = await pipeline.toBuffer();
  before += input.length;
  if (output.length < input.length) {
    writeFileSync(path, output);
    after += output.length;
  } else {
    after += input.length;
  }
}
console.log(
  `cf-postbuild: images ${(before / 1e6).toFixed(2)} MB -> ${(after / 1e6).toFixed(2)} MB`,
);
