# FlyerFinder

Find supermarket flyers and grocery deals near any address in Italy, search for a product across nearby shops, and compare a whole shopping list to see where it costs least.

Data comes from [PromoQui](https://www.promoqui.it), read by the scripts in [`scripts/`](scripts).

![Nearby flyers](docs/screenshots/03-nearby-flyers.png)

## Features

- **Location search**: type an address (geocoded with OpenStreetMap Nominatim) or use the browser's location.
- **Nearby flyers**: grocery flyers around that position, filterable by distance (100 m – 5 km).
- **Flyer viewer**: open any flyer and scroll through its pages.
- **Product search**: current offers for a product near you, with price and discount.
- **Shopping list**: search every item at once and compare shops by estimated total, or compare items one by one.
- **Best route**: a local LLM checks which offers really are the items on your list, then the app picks the cheapest one for each item and lists the shops to visit from nearest to farthest, with what to buy in each and how much skipping a stop would cost.

## Screenshots

| | |
|---|---|
| ![Home](docs/screenshots/01-home.png) | ![Address search](docs/screenshots/02-address-search.png) |
| ![Flyer viewer](docs/screenshots/04-flyer-viewer.png) | ![Product search](docs/screenshots/05-product-search.png) |

![Shopping list comparison](docs/screenshots/06-shopping-list.png)

## Getting started

Requires Node.js 18 or later.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Local LLM for the best route

The **Best Route** view of the shopping list uses an LLM through an OpenAI-compatible API. By default it expects [Ollama](https://ollama.com) on this machine:

```bash
ollama pull qwen3:8b
```

To use another model or server (LM Studio, llama.cpp, a hosted API), set these in `.env.local`:

| Variable | Default | |
|---|---|---|
| `LLM_BASE_URL` | `http://localhost:11434/v1` | Base URL of the chat completions API |
| `LLM_MODEL` | `qwen3:8b` | Model name; `qwen3:30b-instruct` is more accurate but about twice as slow |
| `LLM_API_KEY` | | Only for hosted APIs |
| `LLM_REASONING_EFFORT` | `none` | Turns off the slow "thinking" of reasoning models; leave empty for servers that reject the parameter |
| `LLM_TIMEOUT_MS` | `120000` | Timeout of each request |

Without a reachable model the route is still computed, but from every offer found, so it may include products that only contain an item (e.g. milk chocolate for "latte").

## How it works

The Next.js API routes in [`app/api`](app/api) run the scripts in [`scripts/`](scripts):

| Script | Used by | What it does |
|---|---|---|
| `scraper_flyers.js` | `/api/supermarkets` | Lists grocery flyers near a position through PromoQui's flyer listing |
| `scraper.js` | `/api/products/search`, `/api/products/shopping-list` | Reads product offers near a position from PromoQui's offer and search pages |
| `scraper_flyer_details.js` | `/api/flyers/[id]` | Resolves a flyer's page images from its publication |
| `promoqui.js` | all of the above | Shared helpers: opening the site at a position, reading page data |

The scrapers depend on how promoqui.it is built, so they may need updating when the site changes.

`/api/shopping-plan` builds the best route from the offers the shopping list search found. The LLM ([`lib/llm.js`](lib/llm.js)) only judges which offers match each item and writes the short advice; prices, totals and the order of the shops are computed in [`lib/shoppingPlan.js`](lib/shoppingPlan.js). Prices are per pack as printed in the flyers, so different pack sizes are not compared by unit price.
