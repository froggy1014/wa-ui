// Installs every registry item into its own empty project with the shadcn CLI
// and typechecks the result, so an undeclared file or npm dependency fails here
// instead of in a user's app. Tests the built output: run `pnpm build` first.
//
//   node scripts/test-registry.mjs [item ...]
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const ROOT = resolve(import.meta.dirname, "..");
const BUILT = join(ROOT, "out/r");
const SOURCE_DIR = "components/ui/whatsapp";
const CONCURRENCY = 4;

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));

async function createBaseProject(dir) {
  const { dependencies, devDependencies } = await readJson(join(ROOT, "package.json"));
  const pick = (from, names) => Object.fromEntries(names.map((n) => [n, from[n]]));

  // Only what a fresh shadcn project has. Anything else an item imports must be
  // declared in its registry entry.
  const files = {
    "package.json": {
      name: "registry-fixture",
      private: true,
      dependencies: pick(dependencies, ["react", "react-dom", "clsx", "tailwind-merge"]),
      devDependencies: pick(devDependencies, ["@types/react", "@types/react-dom", "tailwindcss", "typescript"]),
    },
    // Mirrors the strict flags of the Vite React template.
    "tsconfig.json": {
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        module: "ESNext",
        moduleResolution: "bundler",
        jsx: "react-jsx",
        strict: true,
        verbatimModuleSyntax: true,
        skipLibCheck: true,
        noEmit: true,
        paths: { "@/*": ["./src/*"] },
      },
      include: ["src"],
    },
    "components.json": {
      ...(await readJson(join(ROOT, "components.json"))),
      rsc: false,
      registries: {},
      tailwind: { config: "", css: "src/index.css", baseColor: "neutral", cssVariables: true, prefix: "" },
    },
  };

  await mkdir(join(dir, "src/lib"), { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(dir, name), JSON.stringify(content, null, 2));
  }
  await writeFile(join(dir, "src/index.css"), '@import "tailwindcss";\n');
  await cp(join(ROOT, "lib/utils.ts"), join(dir, "src/lib/utils.ts"));
  await exec("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: dir });
}

/** Things tsc can't see: missing stylesheets, public assets, mangled binaries. */
async function checkAssets(item, dir) {
  const errors = [];
  for (const { target, content } of item.files) {
    if (content.includes("�")) {
      errors.push(`${target}: binary file, registry JSON can only carry text`);
    }
    if (!target.endsWith(".tsx")) continue;
    for (const [, path] of content.matchAll(/^import "@\/([^"]+)";/gm)) {
      if (!existsSync(join(dir, "src", path))) errors.push(`${target}: missing ${path}`);
    }
    for (const [, path] of content.matchAll(/["'(](\/[\w./-]+\.(?:png|jpe?g|webp|gif|svg))["')]/g)) {
      errors.push(`${target}: uses public asset ${path}, inline it instead`);
    }
  }
  return errors;
}

async function testItem(name, url, base, workspace) {
  const dir = join(workspace, name);
  try {
    await cp(base, dir, { recursive: true, verbatimSymlinks: true });
    await exec(join(ROOT, "node_modules/.bin/shadcn"), ["add", `${url}/${name}.json`, "--yes", "--cwd", dir], {
      cwd: dir,
      timeout: 180_000,
    });
    const errors = await checkAssets(await readJson(join(BUILT, `${name}.json`)), dir);
    await exec(join(dir, "node_modules/.bin/tsc"), [], { cwd: dir }).catch((e) => errors.push(e.stdout.trim()));
    return errors;
  } catch (e) {
    return [[e.message, e.stdout, e.stderr].filter(Boolean).join("\n").trim()];
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (!existsSync(BUILT)) {
  console.error("out/r not found. Run `pnpm build` first.");
  process.exit(1);
}

const { items } = await readJson(join(BUILT, "registry.json"));
const only = process.argv.slice(2);
const names = items.map((i) => i.name).filter((n) => !only.length || only.includes(n));
if (!names.length) {
  console.error(`No registry item matches: ${only.join(", ")}`);
  process.exit(1);
}
let failed = 0;

const shipped = new Set(items.flatMap((i) => i.files.map((f) => f.path)));
for (const file of await readdir(join(ROOT, SOURCE_DIR))) {
  if (file.endsWith(".tsx") && !shipped.has(`${SOURCE_DIR}/${file}`)) {
    failed++;
    console.error(`✗ ${file} is not in registry.json`);
  }
}

const server = createServer(async (req, res) => {
  try {
    const body = await readFile(join(BUILT, basename(req.url)));
    res.writeHead(200, { "content-type": "application/json" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${server.address().port}`;
const workspace = await mkdtemp(join(tmpdir(), "wa-ui-registry-"));

try {
  const base = join(workspace, "_base");
  await createBaseProject(base);

  const queue = [...names];
  const worker = async () => {
    for (let name; (name = queue.shift()); ) {
      const errors = await testItem(name, url, base, workspace);
      if (errors.length) failed++;
      console.log(errors.length ? `✗ ${name}\n${errors.join("\n").replace(/^/gm, "    ")}` : `✓ ${name}`);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
} finally {
  server.close();
  await rm(workspace, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} failed` : `\nAll ${names.length} items install cleanly`);
process.exit(failed ? 1 : 0);
