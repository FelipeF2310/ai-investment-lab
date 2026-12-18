import { expect, test as base, type Route } from "@playwright/test";
import hosting from "../showcase/vercel.json" with { type: "json" };

// Only loopback static assets can pass. Hold every review request until the test
// supplies an explicit controlled response. No provider or model evidence.
export const test = base.extend<{ posts: Route[] }>({
  posts: async ({ context, baseURL }, use) => {
    const origin = new URL(baseURL!).origin;
    expect(new URL(origin).hostname).toBe("127.0.0.1");
    const posts: Route[] = [];
    const unexpected: string[] = [];
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.href === origin + "/api/review" && request.method() === "POST") {
        posts.push(route);
        return;
      }
      if (
        url.origin !== origin ||
        request.method() !== "GET" ||
        url.pathname.startsWith("/api/") ||
        /VisitorDraft|VisitorQuery/.test(url.href)
      ) {
        unexpected.push(request.method() + " " + url.pathname);
        return route.abort();
      }
      if (request.resourceType() === "document") {
        const response = await route.fetch();
        const headers = response.headers();
        for (const { key, value } of hosting.headers[0].headers)
          headers[key.toLowerCase()] = value;
        return route.fulfill({ response, headers });
      }
      return route.continue();
    });
    await use(posts);
    expect(unexpected).toEqual([]);
  },
});
