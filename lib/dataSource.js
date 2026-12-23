import { Capacitor } from '@capacitor/core';
import { shopsWithCatalog } from '@/lib/catalogs';

// Where the UI gets its data: in the browser from this app's /api routes, in
// the Android app straight from PromoQui and Nominatim (there is no server
// there), using the same lib/promoqui.js code the routes run.

export function isNativeApp() {
    return Capacitor.isNativePlatform();
}

let nativeClient = null;
async function getNative() {
    if (!nativeClient) {
        const [{ createPromoQuiClient }, { createCatalogClient }, { capacitorHttp }, nominatim] = await Promise.all([
            import('@/lib/promoqui'),
            import('@/lib/catalogs'),
            import('@/lib/http/capacitor'),
            import('@/lib/nominatim')
        ]);
        nativeClient = {
            promoqui: createPromoQuiClient(capacitorHttp),
            catalogs: createCatalogClient(capacitorHttp, window.localStorage),
            http: capacitorHttp,
            nominatim
        };
    }
    return nativeClient;
}

async function getApi(path, params) {
    const res = await fetch(`${path}?${new URLSearchParams(params)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
}

export async function searchAddress(query) {
    if (!isNativeApp()) return getApi('/api/geocode', { q: query });
    const { http, nominatim } = await getNative();
    return nominatim.searchAddress(http, query);
}

export async function fetchNearbyFlyers(lat, lon) {
    if (!isNativeApp()) return getApi('/api/supermarkets', { lat, lon });
    const { promoqui, http, nominatim } = await getNative();
    const city = await nominatim.getCityName(http, lat, lon);
    return promoqui.getNearbyFlyers({ lat, lon, city });
}

export async function fetchFlyerPages(flyerUrl) {
    if (!isNativeApp()) return getApi('/api/flyers/details', { url: flyerUrl });
    const { promoqui } = await getNative();
    return promoqui.getFlyerPages(flyerUrl);
}

// Shop websites are looked up once per shop and position
const shopWebsites = new Map();
export function findShopWebsite(name, lat, lon) {
    const key = `${name.toLowerCase()}|${Number(lat).toFixed(3)}|${Number(lon).toFixed(3)}`;
    if (!shopWebsites.has(key)) {
        const lookup = isNativeApp()
            ? Promise.all([import('@/lib/shopWebsite'), import('@/lib/http/capacitor')])
                .then(([{ findShopWebsite: find }, { capacitorHttp }]) => find(capacitorHttp, { name, lat, lon }))
            : getApi('/api/shop-website', { name, lat, lon }).then(data => data.url);
        // Forget failed lookups so the next click retries
        shopWebsites.set(key, lookup.catch(err => {
            shopWebsites.delete(key);
            throw err;
        }));
    }
    return shopWebsites.get(key);
}

// Opens a page outside the app: a new browser tab on the web, the system
// browser in the Android app. `reservedTab` is a tab opened beforehand with
// window.open(), for pages whose address is only known after a request:
// browsers block tabs opened later than the click that asked for them.
export async function openExternal(url, reservedTab = null) {
    if (isNativeApp()) {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url });
    } else if (reservedTab && !reservedTab.closed) {
        reservedTab.location.href = url;
    } else {
        window.open(url, '_blank', 'noopener,noreferrer');
    }
}

// On the website the LLM on the server corrects misspelled names, listed in
// `corrections`; `exact` searches what was typed. The Android app has no LLM.
export async function searchProducts(query, lat, lon, { exact = false } = {}) {
    if (!isNativeApp()) {
        return getApi('/api/products/search', { q: query, lat, lon, ...(exact && { exact: '1' }) });
    }
    const { promoqui } = await getNative();
    return { results: await promoqui.searchProducts({ query, lat, lon }), corrections: [] };
}

// `shopNames` are the shops nearby, nearest first: those that publish prices
// on their website are searched there too, besides the flyers. Names are
// corrected as in searchProducts.
export async function searchShoppingList(items, lat, lon, shopNames = [], { exact = false } = {}) {
    const shops = shopsWithCatalog(shopNames);
    if (!isNativeApp()) {
        return getApi('/api/products/shopping-list', [
            ['items', items.join(',')], ['lat', lat], ['lon', lon],
            ...Object.values(shops).map(shop => ['shop', shop]),
            ...(exact ? [['exact', '1']] : [])
        ]);
    }
    const { promoqui, catalogs } = await getNative();
    const { searchListEverywhere } = await import('@/lib/shoppingSearch');
    return searchListEverywhere({ promoqui, catalogs, items, lat, lon, shops });
}

// The website plans on the server, where the LLM runs. The Android app has no
// server, so it plans on the phone from every offer found, without the LLM.
export async function planShoppingRoute(items, offers, signal) {
    if (!isNativeApp()) {
        const res = await fetch('/api/shopping-plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items, offers }),
            signal
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
        return data;
    }

    const { buildPlan } = await import('@/lib/shoppingPlan');
    const offersByItem = {};
    for (const item of items) {
        offersByItem[item] = offers
            .filter(o => o.item === item && Number.isFinite(o.price) && o.price > 0)
            .map(o => ({ ...o, distance: Number.isFinite(o.distance) ? o.distance : null }));
    }
    return {
        ...buildPlan(items, offersByItem),
        excluded: {},
        llm: { model: null, available: false, summary: null, errors: [] }
    };
}
