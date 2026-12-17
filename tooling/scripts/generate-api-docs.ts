/** biome-ignore-all lint/suspicious/noExplicitAny: script file */
import { execFileSync } from "node:child_process";
import {
  access,
  copyFile,
  cp,
  mkdir,
  readdir,
  readFile,
  stat,
} from "node:fs/promises";
import path from "node:path";
import { Application } from "typedoc";
import {
  atomicWrite,
  createLimiter,
  readJson,
  safeRename,
  sanitizeMdx,
} from "./utils.ts";

const limit = createLimiter(4);

const PACKAGES_DIR = "packages";
const DOCS_ROOT = "apps/web/content/docs";

interface PackageDocTarget {
  pkgDir: string;
  pkgPath: string;
  pkgJson: any;
  entry: string;
  outDir: string;
}

const normalizeEntryPath = (filePath: string) => {
  const normalized = path.resolve(filePath).replaceAll("\\", "/");
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
};

await mkdir(DOCS_ROOT, { recursive: true });

const PKG_DOC_DIRS = (await readdir(PACKAGES_DIR, { withFileTypes: true }))
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

console.log("dirs------------", PKG_DOC_DIRS);

const targets: PackageDocTarget[] = [];
const targetByEntry = new Map<string, PackageDocTarget>();

for (const pkgDir of PKG_DOC_DIRS) {
  const pkgPath = path.join(PACKAGES_DIR, pkgDir);
  const pkgJsonPath = path.join(pkgPath, "package.json");
  const entry = path.join(pkgPath, "src/index.ts").replaceAll("\\", "/");
  try {
    await access(pkgJsonPath);
    await access(entry);
  } catch {
    continue;
  }
  const pkgJson = (await readJson(pkgJsonPath)) as any;
  const major = pkgJson.version.split(".")[0];
  const outDir = path.join(DOCS_ROOT, pkgDir, `v${major}`, "api");
  const target: PackageDocTarget = { pkgDir, pkgPath, pkgJson, entry, outDir };
  targets.push(target);
  targetByEntry.set(normalizeEntryPath(entry), target);
}

// Generate API docs using a single shared TypeScript program and TypeDoc instance
if (targets.length > 0) {
  const app = await Application.bootstrapWithPlugins({
    options: "typedoc.base.config.ts",
    tsconfig: "tsconfig.docs.json",
    entryPointStrategy: "resolve",
    entryPoints: targets.map((t) => t.entry),
  });

  const entries = app.getEntryPoints();
  if (!entries?.length || new Set(entries.map((e) => e.program)).size !== 1) {
    throw new Error("Expected entries from one program");
  }

  // Keep sequential because TypeDoc's options and renderer are shared
  for (const entry of entries) {
    const file = entry.sourceFile.fileName;
    const target = targetByEntry.get(normalizeEntryPath(file));
    if (!target) {
      throw new Error(`No output directory mapped for entry: ${file}`);
    }

    console.log(
      `Generating docs for ${target.pkgJson.name}@${target.pkgJson.version} in ${target.outDir}`,
    );

    app.options.setValue("entryPoints", [file]);
    app.options.setValue("out", target.outDir);
    await app.initializeRepositories([entry]);
    const project = app.converter.convert([entry]);
    app.validate(project);
    if (app.logger.hasErrors()) {
      throw new Error(`TypeDoc validation failed for ${file}`);
    }
    await app.generateOutputs(project);
    if (app.logger.hasErrors()) {
      throw new Error(`TypeDoc output generation failed for ${file}`);
    }
  }
}

// Copy READMEs, custom docs, and write metadata
await Promise.all(
  targets.map((target) =>
    limit(async () => {
      const { pkgDir, pkgPath, pkgJson, outDir } = target;

      await copyFile(
        path.join(pkgPath, "README.md"),
        path.join(outDir, "..", "overview.mdx"),
      );

      // Copy reference docs
      try {
        const customDocsDir = path.join(pkgPath, "docs");
        if ((await stat(customDocsDir)).isDirectory()) {
          await cp(customDocsDir, path.resolve(outDir, ".."), {
            recursive: true,
          });
        }
      } catch {
        // Ignore
      }

      const rootMetaFilePath = path.join(DOCS_ROOT, pkgDir, "meta.json");
      const description = pkgJson.forge?.description || pkgJson.description;
      const tagLine = pkgJson.forge?.tagLine || pkgJson.description;
      const icon =
        pkgJson.forge?.icon || (pkgJson.bin ? "Terminal" : "FileCode");
      const pages = await readdir(path.join(DOCS_ROOT, pkgDir)).then((dirs) =>
        dirs
          .filter((dir) => /^v\d+$/.test(dir))
          .toSorted(
            (a, b) => parseInt(b.slice(1), 10) - parseInt(a.slice(1), 10),
          ),
      );

      const versionMetaPath = path.join(outDir, "..", "meta.json");
      let customVersionMeta: Record<string, unknown> = {};
      try {
        customVersionMeta =
          (await readJson<Record<string, unknown>>(versionMetaPath)) || {};
      } catch {
        // No custom meta.json provided in packages/<pkg>/docs
      }

      await Promise.all([
        atomicWrite(
          rootMetaFilePath,
          JSON.stringify(
            {
              title: pkgJson.name,
              description,
              tagLine,
              lastModified: new Date().toISOString(),
              version: pkgJson.version,
              root: true,
              icon,
              pages,
            },
            null,
            2,
          ),
        ),
        atomicWrite(
          versionMetaPath,
          JSON.stringify(
            {
              title: `Version ${pkgJson.version}`,
              description: tagLine,
              ...customVersionMeta, // Preserves custom "pages" array, titles, and icons from packages/<pkg>/docs/meta.json
            },
            null,
            2,
          ),
        ),
      ]);
    }),
  ),
);

// copy banner image
try {
  await copyFile(
    path.join(process.cwd(), "banner.jpg"),
    path.join(DOCS_ROOT, "banner.jpg"),
  );
} catch {
  // ignore
}

/* ---------------------------------- */
/* 2. Rename .md to .mdx (ASYNC)       */
/* ---------------------------------- */

const walk = async (
  dir: string,
  action: (file: string) => Promise<void>,
): Promise<void> => {
  const entries = await readdir(dir, { withFileTypes: true });
  await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, action);
      } else {
        await action(fullPath);
      }
    }),
  );
};

await walk(DOCS_ROOT, async (file) => {
  let targetFile = file;
  if (file.endsWith(".md")) {
    targetFile = file.replace(/\.md$/, ".mdx");
    await safeRename(file, targetFile);
  }
  // Sanitize only handwritten documentation (overview and custom reference docs outside api/)
  if (
    targetFile.endsWith(".mdx") &&
    !targetFile.includes(`${path.sep}api${path.sep}`) &&
    !targetFile.includes("/api/")
  ) {
    const raw = await readFile(targetFile, "utf-8");
    const sanitized = sanitizeMdx(raw);
    if (sanitized !== raw) {
      await atomicWrite(targetFile, sanitized);
    }
  }
});

/* ---------------------------------- */
/* 3. Inject frontmatter (ASYNC)       */
/* ---------------------------------- */

const commitHash = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();

execFileSync("git", ["add", DOCS_ROOT]);
const changedDocs = execFileSync(
  "git",
  ["status", "--porcelain", "--", DOCS_ROOT],
  { encoding: "utf8" },
)
  .split("\n")
  .filter((f) => {
    console.log(f, f.trim().split(/:|\s+/));
    return f.endsWith(".mdx");
  })
  .map((f) => f.trim().split(/:|\s+/)[1].trim());

console.log(changedDocs);

const DEFINED_IN_REGEXP = /Defined in.*?\((https:\/\/github\.com\/[^)]+)\)/;

const createMeta = async (file: string) => {
  if (!file.endsWith(".mdx")) {
    return;
  }
  const src = await readFile(file, "utf8");

  // Extract title safely
  const title = file.endsWith("api/index.mdx")
    ? "API Docs"
    : file.endsWith("overview.mdx")
      ? "Overview"
      : (src
          .match(/^#\s+(.+)$/m)?.[1]
          ?.replace(/^(Function|Interface|Type alias|Variable):\s*/i, "")
          .replace(/\\+/, "")
          .split("<img")[0]
          .trim() ?? path.basename(file, ".mdx"));

  const editURL = src.match(DEFINED_IN_REGEXP)?.[1];
  const metaPath = file.replace("/api/", "/.meta/").replace(/\.mdx$/, ".json");

  await mkdir(path.dirname(metaPath), { recursive: true });

  await atomicWrite(
    metaPath,
    `${JSON.stringify(
      {
        title,
        editURL,
        commitHash,
        lastModified: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
};

await Promise.all(
  changedDocs.map((f) => limit(() => createMeta(f).catch(() => {}))),
);
