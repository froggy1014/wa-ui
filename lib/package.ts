import { promises as fs } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

interface RegistryFile {
  path: string;
  type: string;
  target?: string;
  content?: string;
}

interface RegistryItem {
  name: string;
  type: string;
  title: string;
  description: string;
  registryDependencies?: string[];
  dependencies?: string[];
  cssVars?: { theme?: Record<string, string> };
  files: RegistryFile[];
  categories?: string[];
}

interface Registry {
  $schema: string;
  name: string;
  homepage: string;
  items: RegistryItem[];
}

/**
 * Tailwind only generates utilities like `bg-wa-*` for theme variables it finds
 * in the app's main stylesheet, not in a CSS file a component imports. Sending
 * the `@theme` block as `cssVars.theme` makes the shadcn CLI write it there.
 */
const getThemeVars = (css: string): Record<string, string> => {
  const theme = css.match(/@theme inline \{([\s\S]*?)\n\}/)?.[1];
  if (!theme) throw new Error("No `@theme inline` block in whatsapp.css");

  return Object.fromEntries(
    Array.from(theme.matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm), ([, name, value]) => [
      name,
      value.replace(/\s+/g, " "),
    ])
  );
};

export const getPackage = async (packageName: string) => {
  const registryPath = join(process.cwd(), "registry.json");
  const registryContent = await readFile(registryPath, "utf-8");
  const registry = JSON.parse(registryContent) as Registry;

  const packageItem = registry.items.find(
    (item) => item.name === packageName
  );

  if (!packageItem) {
    throw new Error(`Package ${packageName} not found in registry`);
  }

  const filesWithContent = await Promise.all(
    packageItem.files.map(async (file) => {
      const filePath = join(process.cwd(), file.path);
      const content = await fs.readFile(filePath, "utf-8");
      return { ...file, content };
    })
  );

  const tokens = filesWithContent.find((file) => file.path.endsWith("/whatsapp.css"));

  return {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    ...packageItem,
    ...(tokens && { cssVars: { theme: getThemeVars(tokens.content) } }),
    files: filesWithContent,
  };
};

export const getAllPackageNames = async () => {
  const registryPath = join(process.cwd(), "registry.json");
  const registryContent = await readFile(registryPath, "utf-8");
  const registry = JSON.parse(registryContent) as Registry;

  return registry.items.map((item) => item.name);
};
