import { defineDocs } from "fumadocs-mdx/macro";
import { createDocsSchema, metaSchema } from "./docs-schema";

export const docs = defineDocs({
  dir: "content/docs",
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
