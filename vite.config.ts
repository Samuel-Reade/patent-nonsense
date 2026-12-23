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
      { tag: "meta", attrs: { property: "og:image", content: `${site}/patent-nonsense.png` }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:image:width", content: "1200" }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:image:height", content: "630" }, injectTo: "head" },
      { tag: "meta", attrs: { property: "og:image:alt", content: "The words Patent Nonsense beside a machine in which a hand, a marble, a fan and a boot ring a bell." }, injectTo: "head" },
      { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" }, injectTo: "head" },
    ] : []),
  }],
});
