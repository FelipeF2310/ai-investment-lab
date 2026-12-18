import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import hosting from "../showcase/vercel.json" with { type: "json" };

// Observe the actual wire request. A mocked route alone could miss changes
// to the browser's Origin behavior under the deployed referrer policy.
test("hosted headers preserve the same-origin review POST", async ({
  page,
  baseURL,
}) => {
  const received = Promise.withResolvers<{ origin?: string; body: string }>();
  const server = createServer(async (req, res) => {
    if (req.method === "POST" && req.url === "/api/review") {
      let body = "";
      for await (const chunk of req) body += chunk;
      received.resolve({ origin: req.headers.origin, body });
      res.writeHead(503).end();
      return;
    }
    const url = new URL(req.url!, baseURL!);
    if (req.method !== "GET" || url.origin !== new URL(baseURL!).origin) {
      res.writeHead(403).end();
      return;
    }
    const asset = await fetch(url);
    for (const { key, value } of hosting.headers[0].headers)
      res.setHeader(key, value);
    res.setHeader("content-type", asset.headers.get("content-type")!);
    res.writeHead(asset.status).end(Buffer.from(await asset.arrayBuffer()));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw Error("Missing loopback listener");
    const origin = "http://127.0.0.1:" + address.port;
    await page.goto(origin);
    await page
      .getByRole("navigation", { name: "Review views" })
      .getByRole("button", { name: "Evidence", exact: true })
      .click();
    await page.getByRole("radio", { name: "Live AI review" }).check();
    await page.getByRole("button", { name: "Request live review" }).click();
    const request = await received.promise;
    expect(request.origin).toBe(origin);
    expect(JSON.parse(request.body).binding.packet_id).toBe(
      "quality-regression",
    );
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
