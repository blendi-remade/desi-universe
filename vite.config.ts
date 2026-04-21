import { defineConfig, loadEnv } from "vite";
import type { Plugin } from "vite";
import { fal } from "@fal-ai/client";

function falProxyPlugin(apiKey: string | undefined): Plugin {
  return {
    name: "fal-proxy",
    configureServer(server) {
      if (apiKey) fal.config({ credentials: apiKey });
      server.middlewares.use("/api/fal/generate", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          return res.end("POST only");
        }
        if (!apiKey) {
          res.statusCode = 500;
          res.setHeader("content-type", "application/json");
          return res.end(JSON.stringify({ error: "FAL_KEY not set in .env" }));
        }
        try {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
          const prompt: string = body.prompt;
          if (!prompt || typeof prompt !== "string") {
            res.statusCode = 400;
            return res.end(JSON.stringify({ error: "missing prompt" }));
          }

          const result: any = await fal.subscribe("fal-ai/flux-2/klein/9b", {
            input: {
              prompt,
              num_inference_steps: body.num_inference_steps ?? 4,
              image_size: body.image_size ?? "square_hd",
              num_images: 1,
              output_format: "jpeg",
            },
            logs: false,
          });
          const imageUrl = result?.data?.images?.[0]?.url ?? result?.images?.[0]?.url;
          if (!imageUrl) throw new Error("no image in fal response");
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ url: imageUrl, prompt }));
        } catch (e: any) {
          res.statusCode = 500;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error: e?.message ?? String(e) }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    server: { port: 5173, host: true },
    build: { target: "es2022" },
    assetsInclude: ["**/*.bin"],
    plugins: [falProxyPlugin(env.FAL_KEY)],
  };
});
