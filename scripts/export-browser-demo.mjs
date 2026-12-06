import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";

const destination = resolve(process.argv[2] || "dist/browser-demo");
const shared = process.argv[3];
if (shared && !/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+$/.test(shared)) {
  throw new Error("Shared asset base must be a same-origin path");
}
const source = new URL("../src/demo/browser/", import.meta.url);
const canonical = new URL("../docs/assets/", import.meta.url);
const style = new URL("../src/demo/public/app.css", import.meta.url);
await mkdir(destination, { recursive: true });
for (const file of ["browser.css", "browser.js", "fixture.js"]) {
  await cp(new URL(file, source), join(destination, file));
}
const entry = await readFile(new URL("index.html", source), "utf8");
await writeFile(
  join(destination, "index.html"),
  shared
    ? entry
        .replace(
          /\.\/assets\/(alvenx-(?:native\.(?:css|mjs)|(?:wordmark|monogram)\.svg))/g,
          shared + "/$1",
        )
        .replace("./assets/fonts/misans/misans.css", shared + "/fonts.css")
    : entry,
);
const nativeAssets = shared
  ? []
  : [
      "alvenx-ui.css",
      "alvenx-glass-controls.css",
      "alvenx-native.css",
      "alvenx-native.mjs",
      "alvenx-native-core.mjs",
      "alvenx-header-optics.css",
      "alvenx-header-transmission.mjs",
    ];
if (!shared) await mkdir(join(destination, "assets"), { recursive: true });
for (const file of shared
  ? []
  : [
      ...nativeAssets,
      "alvenx-wordmark.svg",
      "alvenx-monogram.svg",
      "InstrumentSans-wdth-wght.woff2",
      "InstrumentSans-OFL.txt",
    ]) {
  await cp(new URL(file, canonical), join(destination, "assets", file));
}
if (!shared)
  await cp(new URL("fonts/misans/", canonical), join(destination, "assets/fonts/misans"), {
    recursive: true,
  });
const css = await readFile(style, "utf8");
await writeFile(
  join(destination, "app.css"),
  shared
    ? css.replace(
        'url("/assets/InstrumentSans-wdth-wght.woff2")',
        'url("' + shared + '/fonts/InstrumentSans-wdth-wght.woff2")',
      )
    : css.replaceAll('url("/assets/', 'url("./assets/'),
);
console.log(destination);
