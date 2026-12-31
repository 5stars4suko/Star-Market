# Star Development — v1.1.0
**Minecraft community and marketplace bot by 5stars4suko.**

A single-server Discord bot and hosted storefront for your own Minecraft plugins and mods. This release retains all v1.0.0 marketplace features and adds a professional server layout, branded Discord Components V2 panels, welcome configuration, staff roles and a custom panel publisher.

## Start here (Windows)
1. Install Node.js 22.13+ (Node.js 22 LTS recommended).
2. In Discord Developer Portal create a New Application named **Star Development**, go to Bot and create/reset its token. Keep the token secret.
3. In Installation or OAuth2 URL Generator, enable **Guild Install** with scopes **bot** and **applications.commands**. Invite the bot with Manage Channels, Manage Roles, View Channels, Send Messages, Read Message History, Embed Links, Attach Files, and Use Application Commands. Give the bot role a position above Customer, Developer and Support Team roles.
4. Create a blank community server (or use an existing server), enable Developer Mode in Discord, right-click your server, Copy Server ID.
5. Extract this ZIP. Open PowerShell in its project directory. Copy the configuration:
   ```powershell
   Copy-Item .env.example .env
   notepad .env
   npm install
   npm start
   ```
6. Fill in required DISCORD_TOKEN, DISCORD_CLIENT_ID (Application ID), GUILD_ID, and optional DEVELOPER_IDS. A developer ID is a trusted Discord user ID, not a role ID. Never share .env, token, client secret, Stripe secret, or data directory.
7. Once the console reports ready and reports registered slash commands, run **/setup** as the server owner. The bot creates the categories, channels, roles, permissions and interactive panels. Run again to repair known bot-created channels and refresh posts. It doesn't delete unrelated channels. The Discord role Developer is for visibility/support; admin actions require server owner or explicitly configured developer user IDs. Slash admin commands also require Discord Administrator unless the command permission is customized.
8. Run **/devpanel** to open your control center.

## Upgrade from v1.0.0
Replace the source files in your existing repository and redeploy the **same Railway service** using the **same persistent /data volume** and environment variables. Do not recreate or delete the volume. Run /setup once after the bot is ready. The bot renames its tracked channels/categories, refreshes existing panels, adds missing channels and roles, and preserves their IDs, histories, products, orders, licenses and database records. Setup reapplies the bot's managed channel permission overwrites and may replace old panel messages if Discord refuses an in-place component upgrade; verify any intentionally customized managed-channel permissions afterward. Untracked channels are not deleted.

## Welcome messages
1. In the Discord Developer Portal, select the application > Bot > Privileged Gateway Intents and enable **Server Members Intent**.
2. Add **ENABLE_MEMBER_EVENTS=true** in Railway and redeploy. Keep this false unless the Discord intent is enabled; otherwise Discord may reject login.
3. Run /setup to create the default #welcome channel. Use **/welcome configure** and select any text channel; set your message and enable it. Alternatively use /devpanel > Community > Configure welcome or the dashboard Settings tab. The bot automatically assigns Community Member to new human members while member events are enabled.
4. Use /welcome preview to preview privately, /welcome status to inspect configuration, and /welcome toggle to enable/disable. Existing member roles are not bulk-assigned.

Available placeholders: {user}, {username}, {server}, {membercount}, {shop}, {support}, {rules}. Example: **Welcome {user} to {server}! You are member #{membercount}. Explore {shop} or get assistance in {support}.** The bot restricts allowed mentions to the new member; no mass pings.

## Custom branded messages
**/embed publish** creates a native rich Components V2 container with a header banner, custom Markdown title/body, optional secondary image, optional custom HTTPS header, optional hexadecimal accent color and an optional HTTPS link button. Also available via /devpanel > Community > Publish custom panel. Main marketplace and server panels use the bundled Star Development header and accent containers, with sections and interactive controls. The header is served from your PUBLIC_URL when it is HTTPS; otherwise it is uploaded with the Discord message. Keep your Railway service live so its banner URL stays accessible.

## Hosting (Railway or another Node host)
- Upload the extracted source to a new private GitHub repository, excluding .env and data (the .gitignore already handles this).
- Create a Railway service from the repository or Dockerfile. Set all variables from .env.example in the service variables, set PUBLIC_URL to your assigned HTTPS domain, and attach a persistent volume mounted at /data; set DATA_DIR=/data. Use the platform's PORT (the Dockerfile sets 3000 as default).
- Set the HTTP health endpoint to /health if desired. Run only one replica: the SQLite database and release files reside in the persistent data volume. Back up the database using SQLite-aware backup (or stop the service first) and back up the entire release folder. Do not rely on ephemeral deployment storage.
- For the dashboard, under OAuth2 in the Discord Developer Portal add exact redirect URI:
  PUBLIC_URL/auth/discord/callback
  Fill DISCORD_CLIENT_SECRET in your host variables. Visit PUBLIC_URL/admin and sign in using Discord. The server owner and configured developer IDs can manage the dashboard; other signed-in users reach their customer library.
- PUBLIC_URL must be reachable over HTTPS for customers and Stripe; localhost is only for local testing.

## Monetization setup
Star Development uses Stripe Checkout with USD one-time purchases by default. No payment information is collected by the bot.
1. Start in Stripe test mode. Configure STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.
2. In Stripe's webhook configuration register PUBLIC_URL/stripe/webhook and subscribe to checkout.session.completed, checkout.session.async_payment_succeeded, and charge.refunded.
3. Use test checkout and verify that the paid order appears in /admin?tab=orders, the customer gets the Customer role, DM (if enabled) and /myproducts access.
4. Only after testing, change both variables and webhook to your live Stripe account. You are responsible for policies, refunds, taxes and processor eligibility.
5. Without Stripe configured, the bot remains useful: manually verify off-platform payments and use /access grant. The bot never accepts an unverified payment page redirect as purchase proof.
6. Full refunds revoke the associated order grant. Partial refunds are not automated; handle them and other disputes manually. Existing unrelated grants stay valid. The bot tracks gross paid order value after full refunds, not profit, tax, fees or net settlement.
7. Bundles containing some previously owned products are sold at the full listed bundle price (no prorating). Orders for entirely owned listings are blocked. License and release access is attached to Discord user ID. Customers should never share download URLs or keys.

## Commands
| Command | Use |
|---|---|
| /setup | Create or repair your official server |
| /devpanel | Developer Control Center |
| /product save | Create/update product details, price, compatibility, license and image |
| /product archive | Hide listing without deleting its releases |
| /release publish | Attach a JAR, ZIP or other build and publish version/changelog |
| /bundle save / archive | Create discounted groups of products or hide them |
| /discount save / disable | Create and disable percentage codes with optional expiration |
| /access grant / revoke | Manually grant or revoke all current access to product |
| /licenseadmin issue / revoke / reset | Issue customer key, revoke or reset activations |
| /stats | Marketplace analytics |
| /shop | Browse and buy products |
| /buy | Checkout for product or bundle (optional discount) |
| /myproducts | Customer library, free and purchased products |
| /download | Select any published version of an entitled product |
| /license create / status | Generate or inspect a license (key shown only once) |
| /support | General, bug or purchase ticket |
| /updates enabled:true/false | Opt in or out of free and owned-product release DMs |
| /welcome configure / preview / status / toggle | Configure, preview and control welcome messages |
| /embed publish | Create a custom branded rich message in a selected channel |
| /review | Publish one review per product per customer |

### Publish example
```
/product save slug:cosmic-gear name:Cosmic Gear kind:plugin price:9.99 description:Cosmic PvP gear system versions:1.21.11 license:true
/release publish product:cosmic-gear version:1.0.0 notes:Initial release file:<your jar>
```
Use price 0 for free products. Product slugs are stable unique identifiers; editing a slug creates a new listing. Product license keys are opt-in per listing. Release announcements land in #changelogs; members who opt in with /updates receive DMs for free and entitled products. A release version is unique within each product; keep a new version identifier for updates. No demo products are inserted automatically.

## Dashboard
- Marketplace: public catalog with product art, descriptions, prices, versions, bundles and Stripe checkout.
- My library: Discord sign-in, entitled products and secure version downloads.
- Developer: overview, product editor, release uploader, bundle editor, discount editor, grants, licenses, support ticket list, order history, audit history.
- Files are stored locally and only served via entitlement-checked five-minute links. Links are bearer secrets until they expire; already downloaded files cannot be recalled.
- A license key is only shown once, stored as a SHA-256 hash; device identifiers are hashed. License activation checks access and device limits. This is not DRM and cannot stop redistribution of unprotected builds.

## Integrate licensing into your own plugins/mods
Your separate Minecraft project must call the following JSON endpoint itself when loading or activating a license. Store the key securely in its own config; use a stable randomly generated installation ID persisted on the customer's server (not a hardware fingerprint). Do not embed shared secrets in distributed code.

POST PUBLIC_URL/api/license/validate
Content-Type: application/json
```json
{"key":"STAR-<customer-license>","product":"cosmic-gear","device":"<stable-install-id>","activate":true}
```
Response: {"valid":true,"product":"cosmic-gear"} or {"valid":false}, possibly with reason device_limit or not_activated.
If activate is false, only an already registered device validates. Transport must be HTTPS. Define an outage policy in the Minecraft plugin (short grace, no destructive behavior). The bot does not patch existing JARs or add license checks automatically.

## Server layout
START HERE: start-here, welcome, rules, faq, roles, announcements
MARKETPLACE: plugins, mods, bundles, release-notes, customer-reviews
COMMUNITY: general, suggestions, showcase, Community Lounge (voice)
SUPPORT: support-center, bug-reports, purchase-help
CUSTOMER AREA: customer-lounge, my-downloads (Customer role)
STAFF AREA: staff-chat, ticket-queue, Staff Lounge (voice; staff only)
DEVELOPMENT: control-center, sales-log, activity-log (developer/owner only)
SUPPORT TICKETS: private dynamic ticket channels

Managed roles: Founder, Developer, Community Manager, Moderator, Support Team, Customer, Beta Tester, Contributor, Content Creator, Partner, Community Member, Release Notifications. Founder is assigned to the actual server owner, Developer to configured developer IDs, Customer to entitled customers, Community Member to new human members when member events are enabled, and Release Notifications when a member opts in. Other roles are manually assigned. Existing Customer/Developer/Support Team role IDs and assignments are preserved. Staff channel access is configured through role overwrites; no new role is granted native Administrator, Ban Members, or other dangerous global permissions automatically. Set any actual moderation permissions yourself for trusted staff.

Support uses a structured ticket modal (product, subject, details). Staff can claim tickets; closure requires confirmation. Closed tickets remain for staff history and can be removed manually according to your retention policy.

## Release roadmap covered
0.1.0 setup and permissions · 0.2.0 catalog · 0.3.0 release manager · 0.4.0 support tickets · 0.5.0 signed Stripe payment verification and manual access · 0.6.0 license keys and device limits · 0.7.0 customer analytics · 0.8.0 discounts and bundles · 0.9.0 dashboard and storefront · 1.0.0 consolidated release.

## Validate before public launch
Run npm test and npm run check. Tests exercise the SQLite domain, dashboard HTML, welcome templates and raw Components V2 payloads. The optional Discord builder smoke test runs when discord.js is installed. Syntax and payload checks do not replace Discord/Stripe integration testing. Do a private-server dry run of /setup, two successive setup runs, product publishing, a free download, Stripe test checkout and full refund, license activation and revocation, ticket claim/close, and both developer and ordinary customer dashboard access. Verify all private channels using a non-admin test account. Live external integration requires your bot credentials and payment webhook.
