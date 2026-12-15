import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
// Isolated production-mode island bundle. No dev server or remote assets in the actual rehearsal.
export default defineConfig({
  plugins:[tailwindcss()],
  build:{target:"es2022",outDir:"dist",emptyOutDir:true,sourcemap:false,minify:true,
    lib:{entry:"src/views.tsx",name:"VahedchiTypedBundle",formats:["iife"],fileName:()=>"typed-views.js",cssFileName:"typed-views"}}
});
