import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Adresse publique du site. C'est le seul endroit à changer le jour où
// Square Chess aura son propre domaine (garder la barre oblique finale).
// Elle sert aux balises canonique et d'aperçu de lien, à robots.txt et au sitemap.
export const SITE_URL = "https://pascal-chui.github.io/square-chess/";

function seo(siteUrl: string): Plugin {
  const url = new URL(siteUrl);
  return {
    name: "square-chess-seo",
    transformIndexHtml: (html) => html.replaceAll("%SITE_URL%", url.href),
    generateBundle() {
      const today = new Date().toISOString().slice(0, 10);
      this.emitFile({
        type: "asset",
        fileName: "robots.txt",
        source: `User-agent: *\nAllow: /\n\nSitemap: ${new URL("sitemap.xml", url).href}\n`,
      });
      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source:
          `<?xml version="1.0" encoding="UTF-8"?>\n` +
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
          `  <url>\n    <loc>${url.href}</loc>\n    <lastmod>${today}</lastmod>\n  </url>\n` +
          `</urlset>\n`,
      });
    },
  };
}

export default defineConfig({ base: "./", plugins: [react(), seo(SITE_URL)] });
