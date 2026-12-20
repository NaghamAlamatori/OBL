import { pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const srcRoot = path.resolve(process.cwd(), "src");

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const rel = specifier.slice(2);
    const candidates = [
      path.join(srcRoot, `${rel}.ts`),
      path.join(srcRoot, `${rel}.tsx`),
      path.join(srcRoot, rel, "index.ts"),
      path.join(srcRoot, rel, "index.tsx"),
      path.join(srcRoot, rel),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
  }
  return nextResolve(specifier, context);
}
