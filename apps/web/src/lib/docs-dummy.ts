import { defineDocs } from "fumadocs-mdx/macro";
import { createDocsSchema, metaSchema } from "./docs-schema";

/** Empty collection used when `SKIP_DOCS` is enabled for quick local builds. */
export const docs = defineDocs({
  dir: "content/dummy",
  docs: {
    async: false,
    schema: createDocsSchema,
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
  meta: {
    schema: metaSchema,
  },
});
