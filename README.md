# Twiggy Genie

Order from Twiggy in a web chat or from an MCP client. React and Tailwind power the UI, Node and Express serve commerce and MCP, Supabase stores accounts and commerce state, and Gemini powers Genie.

## Run locally

1. Use Node.js 22.12 or newer and run `npm ci`.
2. Create a Supabase project. In its SQL Editor, run [supabase/schema.sql](supabase/schema.sql). Enable email/password sign-up in Auth. Add `http://localhost:5173` to the allowed redirect URLs and set the site URL to your frontend origin.
3. Copy [.env.example](.env.example) to `.env`. Fill in the Supabase project URL, public anon key, server-only service role key, and Gemini API key. The default model is `gemini-3.5-flash-lite`. Set `GEMINI_MODEL` if your key uses a different Gemini model.
4. Run `npm run seed` once, then start `npm run server:dev` and `npm run dev` in separate terminals.
5. Open [http://localhost:5173](http://localhost:5173), sign up, confirm your email if required, and save a delivery profile.

If sign-up reports an email rate limit, Supabase's built-in mailer allows two Auth emails per hour per project. For a development-only project, you can turn off **Confirm email** in the Email provider settings. For public sign-ups, configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) and keep email confirmation enabled.

The delivery profile requests browser location on first setup. Open Twiggy over HTTPS or localhost and allow location for a better ETA. Without location, estimates use the selected city center. Enter the delivery address separately. The simulator advances an order to delivered over 80 seconds. Totals are in rupees and equal the dish subtotal.

## Demo walkthrough

1. Save a Bengaluru profile with the Jain diet, a peanut allergy, and a ₹500 budget. Ask “Order one Jain Paneer Butter Masala (Regular), D2425, no peanuts.” Open the tool trace to show the lookup, cart edit, and preview.
2. Ask “Make it two.” The ₹456 cart needs a new confirmation. Confirm it and watch the delivery timeline update inside the chat and on the Orders page.
3. After placing an order, select **New chat** and try **Order my usual**. Genie uses past orders to find a meal that still passes current profile, restaurant availability, and budget rules.
4. Open your delivery profile and expand **Connect an MCP client** for the current endpoint and bearer configuration. The same catalog, cart, and orders are available to the authenticated MCP client.

## Deploy

Run `npm ci` and `npm run build`, then run `npm start` on a Node host. The Express server serves the built frontend, API, and MCP from one origin. Set the same environment variables on the host, add its HTTPS origin to Supabase Auth redirect URLs, and run the schema and seed once against the target project. Restart the server after reseeding so it reloads the catalog. Configure the reverse proxy to forward Authorization and allow streaming responses on `/api/chat` and `/api/orders/events`.

For a Vercel frontend, deploy this repository with the Vite preset and output directory `dist`. Run `npm start` on a separate, always-on Node host to preserve Genie's in-memory chat sessions between requests. Set the Supabase and Gemini environment variables on the Node host. Add the Vercel URL to the Supabase Auth redirect settings. Use [Vercel external rewrites](https://vercel.com/docs/routing/rewrites) to forward `/api/:path*` and `/mcp` to the corresponding paths on the Node host so the browser can keep using relative URLs.

## Connect an MCP client

Configure a remote Streamable HTTP server at `https://YOUR_HOST/mcp` (or `http://localhost:3001/mcp` in local MCP Inspector). Set the `Authorization` header to `Bearer YOUR_TOKEN`. MCP clients that support custom bearer headers can use the token directly. For browser clients sending an Origin header, add the exact origin to `MCP_ALLOWED_ORIGINS`. This endpoint uses stateless POST requests.

To get an evaluator token, set `ENABLE_EVAL_TOKEN=true` and restart on a dedicated eval instance. Each request provisions a fresh Supabase Auth user with its own profile and returns its access token. Keep the route disabled on normal public deployments.

```bash
curl -X POST http://localhost:3001/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

For a normal account, sign in through the app and copy the MCP configuration under your delivery profile. Use the supplied URL and Authorization header in your client. Tokens expire according to the Supabase Auth configuration. Copy a fresh configuration when your client needs a new token.

| MCP tool | Main arguments |
| --- | --- |
| `search_restaurants` | Optional `query`, `cuisine`, `diet`, `veg_only`, `exclude_allergens`, `min_rating`, `max_price`, `max_total`, `max_eta`, and spice limits |
| `get_menu` | `restaurant_id` and optional dish filters |
| `add_to_cart` | `dish_id`, `quantity`, `action` (`add`, `set`, `remove`, `replace`, `clear`), optional `replace_dish_id` and `constraints` |
| `view_cart` | Empty object |
| `get_usual` | Optional `constraints` and `add`. Reads past orders and can stage a compatible meal into an empty cart |
| `preview_order` | Optional `constraints` |
| `place_order` | `confirmation_id` from the active preview |
| `track_order`, `cancel_order` | Optional `order_id`. Defaults to the latest order |

Example flow. Search, add a dish using its original dataset ID, call `preview_order`, and present the returned cart and ETA to the user. After their approval, pass its confirmation ID to `place_order`. Above ₹2,000, the first placement request returns a new preview and requires fresh user approval. Cart or profile edits invalidate previews. The account budget always caps the cart, including for high-value orders.

## Evaluations

`npm run eval` runs all 40 supplied intents through the HTTP chat and commerce APIs. It creates fresh eval accounts, parses streamed tool events, checks cart and order constraints, and replies `yes` only after a qualifying preview. It reports task success, constraint violations, average tool calls, latency, token counts and estimated cost. Set both eval price variables in `.env` to calculate cost. Semantic refusal and clarification checks are heuristic. The high-value fixture has a ₹400 budget, so a policy-correct budget rejection can still fail the fixture’s second-confirmation criterion.

Results are pending. The live eval and real MCP client checks require configured Supabase and Gemini credentials.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the data and confirmation flows.
