import { build } from "esbuild";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

await build({
  entryPoints: [join(root, "src", "workbook.js")],
  bundle: true,
  format: "esm",
  minify: true,
  legalComments: "none",
  outfile: join(root, "assets", "workbook.min.js"),
  target: ["es2020"]
});

await build({
  entryPoints: [join(root, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs")],
  bundle: true,
  format: "esm",
  minify: true,
  legalComments: "none",
  outfile: join(root, "assets", "pdf-worker.min.mjs"),
  target: ["es2020"]
});

console.log("workbook bundle built");
