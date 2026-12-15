import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
// Isolated production-mode island bundle. No dev server or remote assets in the actual rehearsal.
export default defineConfig({
  plugins:[tailwindcss()],
  // Vite library mode leaves process.env references dynamic by default. This is a fixed browser build, not a consumer library.
  define:{"process.env.NODE_ENV":JSON.stringify("production")},
  build:{target:"es2022",outDir:"dist",emptyOutDir:true,sourcemap:false,minify:true,
    lib:{entry:"src/views.tsx",name:"VahedchiTypedBundle",formats:["iife"],fileName:()=>"typed-views.js",cssFileName:"typed-views"}}
});
