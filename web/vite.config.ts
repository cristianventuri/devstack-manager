import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Em desenvolvimento a API roda à parte: `npm run dev` na raiz do devstack-manager (porta padrão 4747).
const api = "http://127.0.0.1:4747";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Ferramenta local: um bundle único carrega instantâneo do localhost.
  build: { chunkSizeWarningLimit: 1500 },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": api,
      "/ws": { target: api.replace("http", "ws"), ws: true },
    },
  },
});
