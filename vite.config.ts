import { defineConfig, type Plugin } from "vite";

/** Puts the script and styles inside the page, so the whole game is one file. */
const oneFile = (): Plugin => ({
  name: "one-file",
  enforce: "post",
  generateBundle(_, bundle) {
    const page = bundle["index.html"];
    if (!page || page.type !== "asset") return;
    let html = String(page.source);
    for (const [name, file] of Object.entries(bundle)) {
      if (name === "index.html") continue;
      const code = file.type === "chunk" ? file.code : String(file.source);
      const tag =
        file.type === "chunk"
          ? new RegExp(`<script[^>]*src="[^"]*${name}"[^>]*></script>`)
          : new RegExp(`<link[^>]*href="[^"]*${name}"[^>]*>`);
      const inner =
        file.type === "chunk"
          ? `<script type="module">${code.replace(/<\/script/g, "<\\/script")}</script>`
          : `<style>${code}</style>`;
      // Scripts go last, so the page is there before they run.
      html = html.replace(tag, () => (file.type === "chunk" ? "" : inner));
      if (file.type === "chunk") html += inner;
      delete bundle[name];
    }
    page.source = html;
  },
});
export default defineConfig({
  base: "./",
  plugins: [oneFile()],
  build: { chunkSizeWarningLimit: 4000, modulePreload: false },
});
