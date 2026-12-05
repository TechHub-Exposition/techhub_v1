import { test as base, expect } from "@playwright/test";

/**
 * If previews sit behind Cloudflare Access (deferred: needs a card on the account), and a service
 * token is configured, send its headers on
 * requests to the app's own origin only, so the token never reaches Supabase or any other host.
 */
export const test = base.extend({
  context: async ({ context, baseURL }, provide) => {
    const id = process.env.CF_ACCESS_CLIENT_ID;
    const secret = process.env.CF_ACCESS_CLIENT_SECRET;
    if (id && secret && baseURL) {
      const origin = new URL(baseURL).origin;
      await context.route(
        (url) => url.origin === origin,
        (route) =>
          route.continue({
            headers: {
              ...route.request().headers(),
              "CF-Access-Client-Id": id,
              "CF-Access-Client-Secret": secret,
            },
          }),
      );
    }
    await provide(context);
  },
});

export { expect };
