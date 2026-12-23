import { defineConfig } from "vite";

/**
 * Pages that show a preview of a link want the whole address of the picture, so
 * it can only be added once the site has one: `SITE_URL=https://... npm run build`.
 */
const site = process.env["SITE_URL"]?.replace(/\/$/, "");

export default defineConfig({
  plugins: [{
    name: "address",
    transformIndexHtml: () => (site ? [
      { tag: "link", attrs: { rel: "canonical", href: `${site}/` }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:url", content: `${site}/` }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:image", content: `${site}/preview.png` }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:image:alt", content: "A patent drawing of a machine that rings a bell in far too many steps." }, injectTo: "head" },
      { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" }, injectTo: "head" },
    ] : []),
  }],
});
