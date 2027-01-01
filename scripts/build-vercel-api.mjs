/*
 * Builds the Vercel serverless function `api/index.js` as a self-contained
 * ESM bundle from `server/vercel.ts`.
 *
 * Why a bundle: Vercel's Node runtime executes the function with strict
 * Node ESM resolution — extensionless relative imports and tsconfig "paths"
 * aliases (`@shared/*`) do not resolve there. The server graph relies on
 * both, so shipping per-file transpiled sources crashes at cold start with
 * ERR_MODULE_NOT_FOUND under /var/task. esbuild inlines server/** and
 * shared/** into one file and leaves bare package imports (express, pg,
 * dotenv, ...) external so the lambda resolves them from its own traced
 * node_modules.
 *
 * Usage: npm run build:api   (also run by the Vercel build via vercel.json)
 *
 * esbuild is not declared as a direct devDependency: it resolves to the
 * top-level node_modules/esbuild@0.27.2 already pinned in package-lock.json
 * (hoisted there by tsx's dependency). Declaring it again would churn the
 * 7,000-line lockfile for no resolution change; the lock pins the exact
 * version either way.
 */
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";

const root = process.cwd();
if (!statSync(path.join(root, "package.json")).isFile()) {
  throw new Error("Run this script from the VetFlow repository root.");
}

mkdirSync(path.join(root, "api"), { recursive: true });

/**
 * Resolves the tsconfig alias `@shared/<module>` to `shared/<module>.ts`
 * — esbuild does not read tsconfig "paths" itself.
 */
const sharedAliasPlugin = {
  name: "vetflow-shared-alias",
  setup(build) {
    build.onResolve({ filter: /^@shared\// }, (args) => ({
      path: path.join(root, "shared", `${args.path.slice("@shared/".length)}.ts`),
    }));
  },
};

const result = await esbuild.build({
  entryPoints: [path.join(root, "server/vercel.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  packages: "external",
  outfile: path.join(root, "api/index.js"),
  metafile: true,
  plugins: [sharedAliasPlugin],
  logLevel: "info",
});

if (result.errors.length > 0) process.exit(1);

// Guard: the bundle must contain ONLY first-party server/shared sources.
// A client/** input here would mean the server graph accidentally pulled
// browser code into the lambda bundle.
const inputs = Object.keys(result.metafile.inputs).map((rel) => path.join(root, rel));
const foreign = inputs.filter((file) => {
  const rel = path.relative(root, file);
  return !rel.startsWith("server/") && !rel.startsWith("shared/");
});
if (foreign.length > 0) {
  console.error("Unexpected non-server inputs in the bundle:", foreign);
  process.exit(1);
}

const bytes = statSync(path.join(root, "api/index.js")).size;
console.log(`Bundled server/vercel.ts -> api/index.js (${bytes} bytes; ${inputs.length} first-party modules inlined, packages external).`);
