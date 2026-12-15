import { createMDX } from "fumadocs-mdx/next";

/** Detect GitHub Actions */
const isGitHubActions = process.env.GITHUB_ACTIONS === "true";
const skipDocs = Boolean(process.env.SKIP_DOCS);
const docsCollectionTarget = skipDocs
  ? "./src/lib/docs-dummy.ts"
  : "./src/lib/docs-full.ts";

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  trailingSlash: true,
  turbopack: {
    resolveAlias: {
      "@/lib/docs-collection": docsCollectionTarget,
    },
  },
  typescript: {
    ignoreBuildErrors: Boolean(process.env.VERCEL),
  },
  images: {
    unoptimized: true,
  },
  ...(isGitHubActions && {
    // basePath: "/turboforge", // we are publishing to https://turboforge.js.org/ -- so remove basePath
    output: "export",
  }),
};

export default withMDX(config);
