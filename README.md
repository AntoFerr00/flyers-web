# FlyerFinder

Find supermarket flyers and grocery deals near any address in Italy, search for a product across nearby shops, and compare a whole shopping list to see where it costs least.

Runs as a website or as a standalone Android app. Data comes from [PromoQui](https://www.promoqui.it), read by [`lib/promoqui.js`](lib/promoqui.js).

![Nearby flyers](docs/screenshots/03-nearby-flyers.png)

## Features

- **Location search**: type an address (geocoded with OpenStreetMap Nominatim) or use the browser's location.
- **Nearby flyers**: grocery flyers around that position, filterable by distance (100 m – 5 km).
- **Flyer viewer**: open any flyer and scroll through its pages.
- **Product search**: current offers for a product near you, with price and discount.
- **Shopping list**: search every item at once, in the flyers and in the everyday prices some shops publish online, and compare shops by estimated total, or compare items one by one.
- **Name correction** (website only): a local LLM fixes misspelled product names and translates foreign ones before searching ("parmiggiano", "nutela", "milk"), and one click searches exactly what you typed.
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

### Local LLM

Correcting product names and the **Best Route** view of the shopping list use an LLM through an OpenAI-compatible API. By default it expects [Ollama](https://ollama.com) on this machine:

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

Without a reachable model names are searched as typed, and the route is still computed, but from every offer found, so it may include products that only contain an item (e.g. milk chocolate for "latte"). The Android app has no server to run the model, so it always works this way.

## Android app

The app in [`android/`](android) is the same interface packaged with [Capacitor](https://capacitorjs.com). It needs no server: it reads PromoQui and Nominatim directly from the phone.

To build it you need [Android Studio](https://developer.android.com/studio) (its setup wizard installs the Android SDK) and JDK 21. Then:

```bash
npm run build:android
```

This writes a debug APK to `dist/FlyerFinder.apk`. Copy it to the phone and open it to install, allowing installs from unknown sources when Android asks. On the phone, the back button closes an open flyer and returns from product results to the flyers.

## How it works

[`lib/promoqui.js`](lib/promoqui.js) reads PromoQui with plain HTTP requests:

| Function | What it does |
|---|---|
| `getNearbyFlyers` | Lists grocery flyers near a position through PromoQui's flyer listing |
| `searchProducts`, `searchShoppingList` | Read product offers near a position from PromoQui's offer and search pages |
| `getFlyerPages` | Resolves a flyer's page images from its publication |

[`lib/catalogs.js`](lib/catalogs.js) adds prices that are not in any flyer, read from the websites of shops nearby: Aldi's whole fixed range, and Conad's "Bassi e Fissi" products. Only chains that show prices to any visitor are read; those that need an account, a store or an address first, or that refuse automated visits, are left out. [`lib/productMatch.js`](lib/productMatch.js) keeps products that merely name an item ("Grissini all'olio" for "olio") from passing as its cheapest match.

[`lib/dataSource.js`](lib/dataSource.js) decides where the interface gets its data:

- **Website**: from the Next.js API routes in [`app/api`](app/api), which run `lib/promoqui.js` on the server. Browsers cannot call PromoQui directly because of cross-origin rules.
- **Android app**: from `lib/promoqui.js` running in the app, using Android's native HTTP stack, which those rules do not apply to.

The API routes are named `route.server.js` so that the Android build, a static export, leaves them out (see [`next.config.mjs`](next.config.mjs)).

The code depends on how promoqui.it, aldi.it and spesaonline.conad.it are built, so it may need updating when those sites change.

[`lib/nameCorrection.js`](lib/nameCorrection.js) corrects product names in both searches. The LLM only suggests a name: it is searched too, and used only if it finds more offers than what was typed. A name that some product already has, such as a brand, is replaced only by a respelling or a translation. A name that finds nothing gets a second suggestion.

`/api/shopping-plan` (`planShoppingRoute` in `lib/dataSource.js`) builds the best route from the offers the shopping list search found. The LLM ([`lib/llm.js`](lib/llm.js)) only judges which offers match each item and writes the short advice; prices, totals and the order of the shops are computed in [`lib/shoppingPlan.js`](lib/shoppingPlan.js). Prices are per pack as printed in the flyers, so different pack sizes are not compared by unit price.
