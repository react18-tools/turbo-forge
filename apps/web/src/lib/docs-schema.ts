import { existsSync, readFileSync } from "node:fs";
import { sep } from "node:path";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { z } from "zod";

/**
 * Resolves sidecar `.meta/*.json` metadata for typedoc API pages and validates frontmatter.
 */
export const createDocsSchema = (ctx: { path: string }) => {
  const { path } = ctx;
  const normalizedPath = path.replaceAll("\\", "/");

  return z
    .object({})
    .loose()
    .transform((data) => {
      const jsonPath = (
        normalizedPath.includes("/api/")
          ? path.replace(/[\\/]api[\\/]/, `${sep}.meta${sep}`)
          : path
      ).replace(/\.mdx?$/, ".json");

      if (existsSync(jsonPath)) {
        const content = readFileSync(jsonPath, "utf-8");
        const metadata = JSON.parse(content);

        return {
          ...data,
          ...metadata,
        };
      }

      return data;
    })
    .pipe(
      pageSchema.extend({
        editURL: z.string().optional(),
        commitHash: z.string().optional(),
        lastModified: z.iso.date().optional().or(z.string().optional()),
      }),
    );
};

export { metaSchema };
