import { upgradeWebSocket } from "@hono/bun";
import { Hono } from "hono";
import { z } from "zod";

/**
 * Diagnostics for Step 2: proves a browser can hold a secure WebSocket to this
 * Bun function. Echoes pings and sends a tick every 15 s. No credits are spent.
 */
const instanceId = crypto.randomUUID().slice(0, 8);
const bootedAt = Date.now();

const clientMessage = z.object({ t: z.literal("ping"), id: z.number().int().nonnegative() });

export const spikeRoutes = new Hono();

spikeRoutes.get("/echo", (c) => {
  const url = new URL(c.req.url);
  return c.json({ pathname: url.pathname, instanceId, uptimeMs: Date.now() - bootedAt, runtime: `bun ${Bun.version}` });
});

spikeRoutes.get(
  "/ws",
  upgradeWebSocket(() => {
    let openedAt = 0;
    let ticker: ReturnType<typeof setInterval> | undefined;
    return {
      onOpen(_evt, ws) {
        openedAt = Date.now();
        ws.send(JSON.stringify({ t: "hello", instanceId, runtime: `bun ${Bun.version}` }));
        ticker = setInterval(() => ws.send(JSON.stringify({ t: "tick", connectedMs: Date.now() - openedAt })), 15_000);
      },
      onMessage(evt, ws) {
        if (typeof evt.data !== "string" || evt.data.length > 200) return;
        let json: unknown;
        try {
          json = JSON.parse(evt.data);
        } catch {
          return;
        }
        const msg = clientMessage.safeParse(json);
        if (!msg.success) return;
        ws.send(JSON.stringify({ t: "pong", id: msg.data.id, connectedMs: Date.now() - openedAt }));
      },
      onClose() {
        clearInterval(ticker);
      },
    };
  }),
);
