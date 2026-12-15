import { remarkTypedocMdx } from "@turboforge/remark-typedoc-mdx";
import { defineConfig } from "fumadocs-mdx/config";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";

export default defineConfig({
  mdxOptions: {
    remarkPlugins: [
      remarkMath,
      [remarkTypedocMdx, { normalizeSignatures: false }],
    ],
    rehypePlugins: (v) => [rehypeKatex, ...v],
  },
});
