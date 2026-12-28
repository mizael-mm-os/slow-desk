# Running

## On your machine

You need Node 24 or newer and Docker, running. Nothing else has to be installed or signed up for. Tried on Windows and Linux.

1. `npm install`
2. `npm run setup` creates the secrets, starts PostgreSQL in Docker, applies the migrations and prepares the suggestions.
3. `npm run dev`, then open <http://127.0.0.1:3210>. Use this address, not `localhost`: the store only accepts purchases from its own address.
4. `npm run sender` in another terminal. It confirms bank transfers, sends measurements, releases expired holds and removes old shops. Without it, those things wait.

After updating the code, run `npm run db`.

To remove everything, run `docker rm -f slow-desk-db-1` and `docker volume rm slow-desk_data`, then delete the folder.

### Busy ports, or a second copy

The store uses port 3210 and the database 55460. To choose others, set them for the first `npm run setup`, which remembers them:

```sh
COMPOSE_PROJECT_NAME=slow-desk-two DB_PORT=55470 STORE_PORT=3220 npm run setup
npm run dev -- -p 3220
```

In PowerShell, set each one first: `$env:COMPOSE_PROJECT_NAME = "slow-desk-two"`.

## Commands

| Command | What it does |
|---|---|
| `npm run learn` | Works out the suggestions again from the generated history |
| `npm run status` | Shows 7 numbers and ends with code 1 when something needs attention |
| `npm run sender -- --retry-stuck` | Puts back in line what failed 8 times |
| `npm run test:logic`, `test:db`, `test:learn`, `test:race`, `test:lab`, `test:lab-race` | Tests, each in about a minute or less |
| `npm run test:routes` | Starts the built store on ports 3211 and 3212 and tests the routes. Run `npm run build` first |
| `npm run test:browser` | Starts the built store on port 3213 and walks through it in Chromium. Run `npm run build` and `npx playwright install chromium` first |
| `npm run test:browser:short` | The same with fewer screen sizes. It is what runs on GitHub |

`GET /api/health` is public and only says whether the store can reach its databases. The numbers stay in `npm run status`.

## In public

Set `STORE_MODE=public`. The store then refuses to start unless:

- `STORE_URL` uses https.
- `TRUSTED_PROXY` is set.
- Every secret is random, different from the others and different from the example.
- `LIMIT_MULTIPLIER` is 1.

It also sends `Strict-Transport-Security` and marks the cookie as `Secure`.

### The contact button

`CONTACT_URL` is optional and must be an `https` address. Left empty, the page shows no contact button.

### The proxy

Limits are counted per visitor address, so the store must know which address to believe.

| `TRUSTED_PROXY` | Address used |
|---|---|
| `none` | None. `X-Real-IP` and `X-Forwarded-For` are ignored and all visitors share the same limits. Right for local use, too strict for a public store |
| `nginx` | `X-Real-IP`, and only that |

With `nginx`, the proxy must **overwrite** the header. Without this line, anyone can choose their own address:

```nginx
location / {
  proxy_pass http://127.0.0.1:3210;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $remote_addr;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

If another proxy sits in front of nginx, configure nginx's `real_ip` module first, or every visitor will look like that proxy.

The app must listen only on `127.0.0.1`. The scripts already do that.

## Limits

| What | Limit per address |
|---|---|
| New shops | 30 in 10 minutes |
| Orders | 30 in 10 minutes |
| Experiments, all three together | 30 in 10 minutes |
| Payment notices with a bad signature | 30 in 10 minutes. Good ones are not limited |

IPv6 addresses are grouped by /64. Whoever was refused is remembered in memory, and does not reach the database again until the limit resets.

No visitor is asked to wait more than 10 minutes.

Many people can share one address, such as an office or a phone carrier. So old shops never block a new visitor: past `SHOPS_PER_ADDRESS` active shops (30), the oldest one of that same address leaves, as long as it has no order in progress and no activity for 10 minutes. If there is none, the answer is `busy`. The shop keeps only a keyed summary of the address, and it is deleted with the shop.

At `MAX_SHOPS` shops in total, a new visitor takes the place of the oldest shop with no activity for 30 minutes and no order in progress. If there is none, the answer is `busy`.
