// Installs every registry item into its own empty project with the shadcn CLI
// then typechecks and builds it, so an undeclared file, npm dependency or theme
// token fails here instead of in a user's app. Tests the built output: run `pnpm build` first.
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
// Keeps a hung npm registry from outliving the CI job before results print.
const TIMEOUT = 90_000;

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
      devDependencies: pick(devDependencies, ["@types/react", "@types/react-dom", "@tailwindcss/vite", "tailwindcss", "typescript", "vite"]),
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
        noUnusedLocals: true,
        noUnusedParameters: true,
        verbatimModuleSyntax: true,
        skipLibCheck: true,
        noEmit: true,
        types: ["vite/client"],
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
  await writeFile(join(dir, "index.html"), '<script type="module" src="/src/main.ts"></script>\n');
  await writeFile(
    join(dir, "vite.config.mjs"),
    `import tailwindcss from "@tailwindcss/vite";
export default { plugins: [tailwindcss()], resolve: { alias: { "@": import.meta.dirname + "/src" } } };
`
  );
  await cp(join(ROOT, "lib/utils.ts"), join(dir, "src/lib/utils.ts"));
  await exec("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: dir, timeout: TIMEOUT });
}

/** Things tsc and the bundler can't see: public assets and mangled binaries. */
function checkFiles(item) {
  const errors = [];
  for (const { target, content } of item.files) {
    if (content.includes("�")) {
      errors.push(`${target}: binary file, registry JSON can only carry text`);
    }
    if (!target.endsWith(".tsx")) continue;
    for (const [, path] of content.matchAll(/["'(](\/[\w./-]+\.(?:png|jpe?g|webp|gif|svg))["')]/g)) {
      errors.push(`${target}: uses public asset ${path}, inline it instead`);
    }
  }
  return errors;
}

/** Every `wa` utility the item uses must exist in the CSS the app ships. */
async function checkStyles(item, dir) {
  const assets = join(dir, "dist/assets");
  const sheets = (await readdir(assets)).filter((f) => f.endsWith(".css"));
  const css = (await Promise.all(sheets.map((f) => readFile(join(assets, f), "utf8")))).join("\n");
  const source = item.files.filter((f) => f.target.endsWith(".tsx")).map((f) => f.content).join("\n");
  const used = new Set(source.match(/(?<![\w-])[a-z]+(?:-[a-z]+)*-wa(?:-[a-z0-9]+)*(?![\w-])/g));
  return [...used]
    .filter((name) => !new RegExp(`${name}(?![\\w-])`).test(css))
    .map((name) => `no CSS generated for "${name}"`);
}

async function testItem(name, url, base, workspace) {
  const dir = join(workspace, name);
  try {
    await cp(base, dir, { recursive: true, verbatimSymlinks: true });
    await exec(join(ROOT, "node_modules/.bin/shadcn"), ["add", `${url}/${name}.json`, "--yes", "--cwd", dir], {
      cwd: dir,
      timeout: TIMEOUT,
    });
    // Use the item the way an app would, starting from the file it is named after.
    await writeFile(
      join(dir, "src/main.ts"),
      `import "./index.css";\nimport * as item from "@/${SOURCE_DIR}/${name}";\nconsole.log(item);\n`
    );
    const item = await readJson(join(BUILT, `${name}.json`));
    const errors = checkFiles(item);
    const bin = (tool) => join(dir, "node_modules/.bin", tool);
    await exec(bin("tsc"), [], { cwd: dir }).catch((e) => errors.push(e.stdout.trim()));
    if (!errors.length) {
      await exec(bin("vite"), ["build"], { cwd: dir });
      errors.push(...(await checkStyles(item, dir)));
    }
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
