// Builds a shopping route: every list item bought where it is cheapest, with
// the shops to visit ordered from nearest to farthest. All prices and totals
// are computed here; the LLM only decides which offers match each item and
// describes the result.

// Prices this close count as the same, so the nearer or already-visited shop wins
const PRICE_TIE = 0.005;

const roundCents = (value) => Math.round(value * 100) / 100;
const byDistance = (a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity);

// offersByItem: { [item]: [{ shop, distance, name, price, description, discount, image }] }
// holding only offers that really are that item.
export function buildPlan(items, offersByItem) {
    const found = items.filter(item => (offersByItem[item] || []).length > 0);
    const missing = items.filter(item => !found.includes(item));

    const picks = pickCheapest(found, offersByItem);

    // One stop per shop, nearest first
    const stopsByShop = new Map();
    for (const item of found) {
        const offer = picks[item];
        if (!stopsByShop.has(offer.shop)) {
            stopsByShop.set(offer.shop, { shop: offer.shop, distance: offer.distance, items: [] });
        }
        stopsByShop.get(offer.shop).items.push({ item, ...offer });
    }
    const stops = [...stopsByShop.values()].sort(byDistance);

    for (const stop of stops) {
        stop.subtotal = roundCents(stop.items.reduce((sum, i) => sum + i.price, 0));
        stop.skipCost = skipCost(stop, stops, offersByItem);
    }

    const total = roundCents(stops.reduce((sum, s) => sum + s.subtotal, 0));
    const bestSingleShop = cheapestSingleShop(found, offersByItem);

    return {
        stops,
        missing,
        total,
        bestSingleShop,
        savings: bestSingleShop ? roundCents(bestSingleShop.total - total) : null
    };
}

function pickCheapest(items, offersByItem) {
    const picks = {};
    const visited = new Set();
    const tied = {};

    // Items whose lowest price is in a single shop decide which shops get visited...
    for (const item of items) {
        const offers = offersByItem[item];
        const min = Math.min(...offers.map(o => o.price));
        tied[item] = offers.filter(o => o.price <= min + PRICE_TIE).sort(byDistance);
        if (new Set(tied[item].map(o => o.shop)).size === 1) {
            picks[item] = tied[item][0];
            visited.add(picks[item].shop);
        }
    }

    // ...then price ties go to a shop already on the route, or else the nearest one
    for (const item of items) {
        if (picks[item]) continue;
        picks[item] = tied[item].find(o => visited.has(o.shop)) || tied[item][0];
        visited.add(picks[item].shop);
    }
    return picks;
}

// Extra cost of skipping this stop and buying its items at the other stops on
// the route instead; null when some item is not sold at any other stop.
function skipCost(stop, stops, offersByItem) {
    const otherShops = new Set(stops.filter(s => s !== stop).map(s => s.shop));
    let extra = 0;
    for (const pick of stop.items) {
        const alternatives = offersByItem[pick.item].filter(o => otherShops.has(o.shop));
        if (alternatives.length === 0) return null;
        extra += Math.min(...alternatives.map(o => o.price)) - pick.price;
    }
    return roundCents(extra);
}

// The cheapest shop selling every item, to compare against the multi-shop route
function cheapestSingleShop(items, offersByItem) {
    if (items.length === 0) return null;
    const shops = new Map();
    for (const item of items) {
        for (const offer of offersByItem[item]) {
            if (!shops.has(offer.shop)) shops.set(offer.shop, { shop: offer.shop, distance: offer.distance, prices: {} });
            const prices = shops.get(offer.shop).prices;
            prices[item] = Math.min(prices[item] ?? Infinity, offer.price);
        }
    }

    let best = null;
    for (const shop of shops.values()) {
        if (!items.every(item => item in shop.prices)) continue;
        const total = roundCents(items.reduce((sum, item) => sum + shop.prices[item], 0));
        if (!best || total < best.total) best = { shop: shop.shop, distance: shop.distance, total };
    }
    return best;
}
