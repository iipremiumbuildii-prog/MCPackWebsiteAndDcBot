# SkyGen Store (Cloudflare Workers edition)

Your site plus Discord-verified Stripe checkout, running entirely on Cloudflare: one Worker serves `public/`
and the API, **D1** replaces SQLite, and Discord is called over REST (no always-on bot process).

```
Browser ──> Worker (public/ + /api) ──> Stripe Checkout (hosted)
               │  ▲                          │ signed webhook
               │  └──────────────────────────┘
               ├── D1: links, orders, stripe_events, skins
               ├── Discord REST: membership check, roles, DMs
               └── Game plugin polls /api/plugin/deliveries, applies rewards, acks
```

## Deploy (about 10 minutes)

```bash
npm install
npx wrangler login
npx wrangler d1 create skygen          # copy the database_id into wrangler.jsonc
npm run db:init                        # creates the tables
```

1. **`wrangler.jsonc` vars:** set `DISCORD_GUILD_ID`, `DISCORD_INVITE_URL`, optionally `DISCORD_NOTIFY_CHANNEL_ID` and the `ROLE_DONATOR_1..3` role IDs.
2. **Deploy:** `npm run deploy`. It goes to `https://skygen-store.ii-premiumbuild-ii.workers.dev` and does not touch your current `premiumskygen` Worker.
3. **Secrets** (each command asks you to paste the value):
   ```bash
   npx wrangler secret put STRIPE_SECRET_KEY      # sk_test_... first, sk_live_... later
   npx wrangler secret put DISCORD_BOT_TOKEN
   npx wrangler secret put SESSION_KEYS           # two long random strings, comma separated
   npx wrangler secret put PLUGIN_API_KEY         # long random string, also put in your plugin
   ```
4. **Stripe webhook:** Dashboard → Developers → Webhooks → Add endpoint
   `https://skygen-store.ii-premiumbuild-ii.workers.dev/webhook/stripe`
   events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`.
   Copy its signing secret: `npx wrangler secret put STRIPE_WEBHOOK_SECRET`.
5. **Discord:** the bot needs to be in your server (permissions: *Send Messages*, plus *Manage Roles* if you use roles, with its role ranked above the donator roles).
6. **Test with test mode first** (use a Stripe Sandbox's `sk_test_` key and a test-mode webhook): card `4242 4242 4242 4242`.

### Going live
Switch to your live `sk_live_` key and a **live-mode** webhook (it has a different signing secret), then to replace your current site change `"name"` to `"premiumskygen"` and `BASE_URL` to `https://premiumskygen.ii-premiumbuild-ii.workers.dev` in `wrangler.jsonc` and run `npm run deploy` again. **That overwrites the existing `premiumskygen` Worker**, so keep a copy of its current code first.

## What your game plugin must do

All calls send `Authorization: Bearer <PLUGIN_API_KEY>`.

```bash
# NEW: register a Discord<->Minecraft link when a player finishes /connect + /link
curl -X PUT $BASE/api/plugin/link -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"discordId":"123456789012345678","uuid":"<mc uuid>","xuid":"<optional>","gamertag":"Name"}'

# poll for paid orders (claimed for 120s, re-offered if not acked)
curl -H "Authorization: Bearer $KEY" "$BASE/api/plugin/deliveries?limit=10"
# after rewards are applied
curl -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d '{}' "$BASE/api/plugin/deliveries/<orderId>/ack"

# optional: upload skin on join (64x64 / 128x128 PNG; ?slim=1 for 3px arms)
curl -X PUT -H "Authorization: Bearer $KEY" -H "Content-Type: image/png" --data-binary @skin.png "$BASE/api/plugin/skin/<uuid>"
```
The site can only verify players who exist in the `links` table, so your link plugin must call `PUT /api/plugin/link` (or write rows into D1 some other way).

## Differences from the Express version
- No Node server or bot process to keep alive; Stripe and Discord are called with plain `fetch`, so there are no runtime dependencies.
- Sessions are HMAC-signed cookies (same behaviour as before, 2-hour expiry, key rotation via comma-separated `SESSION_KEYS`).
- Rate limiting covers `/api/verify` and `/api/checkout` (kept in D1). The read-only endpoints are no longer limited.
- Skins uploaded by the plugin are stored in D1 instead of on disk.
- `npm test` runs a local end-to-end smoke test (SQLite stands in for D1, Stripe and Discord are mocked).

## Before real money
Keep refunds in mind (`charge.refunded` isn't handled automatically), rotate `SESSION_KEYS`/`PLUGIN_API_KEY` to long random values, never commit `.dev.vars`, and make sure your terms/refund policy are posted, since Stripe may ask about them for in-game items.

## Running from this repository

This `store/` folder is the full source of the live storefront and API
(`https://skygen-store.ii-premiumbuild-ii.workers.dev`). The Worker is deployed from here, not from a
copy somewhere else on the PC.

```bash
cd store
npm ci
npm test                 # local end-to-end smoke test (SQLite + mocked Stripe/Discord)
npx wrangler deploy      # what .github/workflows/deploy-store.yml does on a push to main
```

The GitHub workflow needs two repository secrets: `CLOUDFLARE_API_TOKEN` (Workers Scripts:Edit,
D1:Edit, Account Settings:Read) and `CLOUDFLARE_ACCOUNT_ID`. Runtime secrets stay on the Worker and
are never committed: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `DISCORD_BOT_TOKEN`,
`SESSION_KEYS`, `PLUGIN_API_KEY`, `ADMIN_PASSWORD_HASH`, optionally `TURNSTILE_SECRET` /
`TURNSTILE_SITEKEY`.

Database changes: fresh databases use `schema.sql`; an existing live database uses the small
migration files, for example:

```bash
npx wrangler d1 execute skygen --remote --file=migration-delivery-ads.sql
```

## Delivery retries

Every paid order is queued for the Discord bot (`GET /api/plugin/deliveries`) and becomes an
in-game `give.package`. When the game refuses one, the order keeps the reason
(`delivery_error`) and the attempt count, and is offered again automatically up to three times —
so adding a missing in-game package heals paid orders without anyone touching them. Staff can see
failed deliveries with their reason under Testers → Deliveries, retry one, or retry every failed
one after a fix. `cancelled in game` is the buyer's own choice and is never forced again.

## Sponsor ads

Advertisers use `/advertise` (no card payment). Staff approve the ad in Testers → Sponsor ads
after recording the invoice reference and amount; approved ads rotate into the top strip and home
cards. Impressions and clicks are counted, and every click goes through `/ad/<id>` before the
redirect. No advertiser data is shared with visitors.
