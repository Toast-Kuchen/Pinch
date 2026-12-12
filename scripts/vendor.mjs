// Kopiert die Dateien für Texterkennung (Tesseract.js) und PDF (pdf.js) aus node_modules nach public/vendor/,
// damit die App ohne CDN und offline läuft. Läuft automatisch vor „npm run dev“ und „npm run build“.
// public/vendor/ steht in .gitignore: Die Dateien kommen aus den fest eingetragenen Paketversionen (package.json).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nm = (...p) => join(root, "node_modules", ...p);
const out = join(root, "public", "vendor");
const version = (pkg) => JSON.parse(readFileSync(nm(pkg, "package.json"), "utf8")).version;

/** [Quellordner, Datei im Quellordner, Zieldatei] */
const tesseract = [
  [nm("tesseract.js"), "dist/tesseract.esm.min.js"],
  [nm("tesseract.js"), "dist/worker.min.js"],
  // Kern: mit und ohne SIMD, nur LSTM. Der Kern sucht seine .wasm-Datei neben sich, darum liegt alles im selben Ordner.
  ...["tesseract-core-simd-lstm.js", "tesseract-core-simd-lstm.wasm", "tesseract-core-lstm.js", "tesseract-core-lstm.wasm"].map((f) => [nm("tesseract.js-core"), f]),
  [nm("@tesseract.js-data", "deu"), "4.0.0_best_int/deu.traineddata.gz"],
];
const pdfjs = [
  // Legacy-Build für ältere Safari-Versionen: nur Bibliothek und Worker
  [nm("pdfjs-dist"), "legacy/build/pdf.min.mjs"],
  [nm("pdfjs-dist"), "legacy/build/pdf.worker.min.mjs"],
];

const missing = [...tesseract, ...pdfjs].filter(([d, f]) => !existsSync(join(d, f)));
if (missing.length) {
  console.error("Pakete für Foto- und PDF-Import fehlen. Bitte zuerst „npm ci“ ausführen.");
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
for (const [dir, files, licenses] of [
  ["tesseract", tesseract, [[nm("tesseract.js", "LICENSE.md"), "LICENSE-tesseract.js.md"], [nm("tesseract.js-core", "LICENSE"), "LICENSE-tesseract.js-core"]]],
  ["pdfjs", pdfjs, [[nm("pdfjs-dist", "LICENSE"), "LICENSE"]]],
]) {
  mkdirSync(join(out, dir), { recursive: true });
  for (const [d, f] of files) cpSync(join(d, f), join(out, dir, f.split("/").pop()));
  for (const [src, name] of licenses) if (existsSync(src)) cpSync(src, join(out, dir, name));
}
console.log(`Tesseract.js ${version("tesseract.js")} + Kern ${version("tesseract.js-core")} + Daten deu ${version("@tesseract.js-data/deu")}, pdf.js ${version("pdfjs-dist")} → public/vendor`);
