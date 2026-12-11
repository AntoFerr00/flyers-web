// Everyday prices from supermarkets' own websites, for products that are not
// in any flyer. Uses the same `http` function as lib/promoqui.js.
//
// Only chains that show prices to any visitor are read:
// - Aldi: its whole fixed range, listed by category.
// - Conad: only its "Bassi e Fissi" products, the ones priced before a store
//   is chosen. Every other price comes back as 0 and is skipped.
// Others need a store, an account or a delivery address first (Coop, Basko,
// the rest of Conad), or refuse automated visits (Carrefour, Bennet, Pam,
// Esselunga, Eurospin): leave those out rather than work around it.
import { isProduct } from '@/lib/productMatch';

const USER_AGENT = 'FlyerFinder/1.0 (https://github.com/AntoFerr00/flyers-web)';
const ALDI_URL = 'https://www.aldi.it';
const CONAD_URL = 'https://spesaonline.conad.it';

const CACHE_HOURS = 12;
const CACHE_KEY = 'flyerfinder-aldi-catalog';
const ALDI_PAGE_SIZE = 60;
const ALDI_MAX_PAGES = 10;
// Sections with no groceries, or repeating products listed elsewhere
const ALDI_SKIPPED = /^(abbigliamento|elettronica|tempo-libero|animali|natale|super-risparmio|prezzi-bloccati)/;
const PARALLEL_REQUESTS = 4;
// Offers kept per item and chain, cheapest first
const MAX_PER_ITEM = 5;

const CHAINS = [
    { id: 'aldi', label: 'Aldi', matches: name => /^aldi\b/i.test(name) },
    { id: 'conad', label: 'Conad', matches: name => /\bconad\b/i.test(name) && !/parafarmacia|ottico|pet|distributore/i.test(name) }
];

// Which nearby shops have online prices: the nearest one of each chain, as
// { chain: shop name }. `shopNames` must be ordered by distance.
export function shopsWithCatalog(shopNames) {
    const shops = {};
    for (const { id, matches } of CHAINS) {
        const shop = shopNames.find(matches);
        if (shop) shops[id] = shop;
    }
    return shops;
}

function decodeHtml(text) {
    return (text || '')
        .replace(/&quot;|&#34;/g, '"').replace(/&#39;|&#x27;|&apos;/g, "'")
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&').trim();
}

function parseEuro(text) {
    const price = parseFloat((text || '').replace(/[^\d,]/g, '').replace(',', '.'));
    return Number.isFinite(price) && price > 0 ? price : null;
}

// Price per kg or litre, e.g. "€7.38/kg", for `price` buying `amount` of `unit`
function pricePerUnit(price, amount, unit) {
    const [base, perBase] = { kg: ['kg', 1], g: ['kg', 1000], l: ['l', 1], ml: ['l', 1000] }[unit] || [];
    return base && price && amount > 0 ? `€${(price / amount * perBase).toFixed(2)}/${base}` : '';
}

function parseAldiPage(html) {
    return html.split('data-test="product-tile"').slice(1).map(tile => {
        const text = className => {
            const match = tile.match(new RegExp(`${className}"[^>]*>(?:\\s|<!--.*?-->|<p[^>]*>|<span[^>]*>)*([^<]+)`));
            return decodeHtml(match && match[1]);
        };
        const discounted = tile.match(/base-price__discounted"[^>]*>([^<]+)/);
        const price = parseEuro(discounted ? discounted[1] : text('base-price__regular'));
        const before = discounted && parseEuro((tile.match(/<del[^>]*>([^<]+)/) || [])[1]);
        const path = (tile.match(/href="(\/prodotto\/[^"]+)"/) || [])[1];
        const image = (tile.match(/<img[^>]*\ssrc="(https:[^"]+)"/) || [])[1];
        // "(7,38 €/1 kg)", but also per 100 g or 10 l
        const perUnit = text('product-tile__comparison-price').match(/([\d.,]+)\s*€\s*\/\s*(\d+)\s*(kg|g|l|ml)\b/i);
        const from = tile.match(/Disponibile dal (\d{2})\.(\d{2})\.(\d{4})/);
        return {
            name: text('product-tile__name'),
            brand: text('product-tile__brandname'),
            price,
            size: text('product-tile__unit-of-measurement'),
            perUnit: perUnit ? pricePerUnit(parseEuro(perUnit[1]), Number(perUnit[2]), perUnit[3].toLowerCase()) : '',
            discount: before > price ? `-${Math.round((1 - price / before) * 100)}%` : null,
            image: decodeHtml(image) || null,
            url: path ? `${ALDI_URL}${path}` : null,
            from: from ? `${from[3]}-${from[2]}-${from[1]}` : null
        };
    }).filter(p => p.name && p.price && p.url);
}

function parseConadSearch(html) {
    const products = [];
    for (const card of html.split(/(?=\sdata-product=)/).slice(1)) {
        const data = card.match(/data-product=(?:"([^"]*)"|'([^']*)')/);
        let p;
        try {
            p = JSON.parse(decodeHtml(data[1] || data[2]));
        } catch (e) {
            continue;
        }
        if (!(p.basePrice > 0) || !p.nome || /animali/i.test(p.categoriaPrimoLivello || '')) continue;
        const unit = { KG: 'kg', GR: 'g', LT: 'l', ML: 'ml' }[p.netQuantityUm];
        const path = (card.match(/href="(\/p\/[^"]+)"/) || [])[1];
        products.push({
            name: p.nome,
            brand: p.marchio || '',
            price: p.basePrice,
            size: '', // already in the name
            perUnit: pricePerUnit(p.basePrice, p.netQuantity, unit),
            discount: null,
            image: p.defaultImgSrc || null,
            url: path ? `${CONAD_URL}${path}` : `${CONAD_URL}/search?query=${encodeURIComponent(p.nome)}`,
            from: null
        });
    }
    return products;
}

// Runs `task` on every entry, a few at a time
async function mapLimited(entries, task) {
    const results = new Array(entries.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(PARALLEL_REQUESTS, entries.length) }, async () => {
        while (next < entries.length) {
            const index = next++;
            results[index] = await task(entries[index]);
        }
    }));
    return results;
}

// `storage` (localStorage in the app) keeps Aldi's range between launches.
export function createCatalogClient(http, storage = null) {
    let aldi = null; // { time, products: Promise }

    async function getHtml(url) {
        const res = await http({ url, method: 'GET', headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'it-IT' } });
        if (res.status < 200 || res.status >= 300) throw new Error(`Request failed (${res.status}): ${url}`);
        return res.text;
    }

    const isFresh = time => Date.now() - time < CACHE_HOURS * 3600 * 1000;

    async function downloadAldi() {
        const index = await getHtml(`${ALDI_URL}/prodotti`);
        const sections = [...new Set([...index.matchAll(/href="\/prodotti\/([a-z0-9-]+\/k\/\d+)"/g)].map(m => m[1]))]
            .filter(path => !ALDI_SKIPPED.test(path));
        const pages = await mapLimited(sections, async path => {
            const products = [];
            for (let page = 1; page <= ALDI_MAX_PAGES; page++) {
                const found = parseAldiPage(await getHtml(`${ALDI_URL}/prodotti/${path}?page=${page}`));
                products.push(...found);
                if (found.length < ALDI_PAGE_SIZE) break;
            }
            return products;
        });
        const products = [...new Map(pages.flat().map(p => [p.url, p])).values()];
        if (products.length === 0) throw new Error('No products found on aldi.it');
        return products;
    }

    function getAldi() {
        if (aldi && isFresh(aldi.time)) return aldi.products;
        try {
            const saved = storage && JSON.parse(storage.getItem(CACHE_KEY));
            if (saved && isFresh(saved.time)) {
                aldi = { time: saved.time, products: Promise.resolve(saved.products) };
                return aldi.products;
            }
        } catch (e) { }

        const time = Date.now();
        const current = { time, products: downloadAldi() };
        aldi = current;
        current.products.then(products => {
            try {
                if (storage) storage.setItem(CACHE_KEY, JSON.stringify({ time, products }));
            } catch (e) { }
        }, () => {
            if (aldi === current) aldi = null; // retry on the next search
        });
        return current.products;
    }

    const finders = {
        aldi: async item => {
            const today = new Date().toISOString().slice(0, 10);
            return (await getAldi()).filter(p => (!p.from || p.from <= today)
                && isProduct(item, p.name, { brand: p.brand, headOnly: true }));
        },
        conad: async item => parseConadSearch(await getHtml(`${CONAD_URL}/search?query=${encodeURIComponent(item)}`))
            .filter(p => isProduct(item, p.name, { brand: p.brand }))
    };

    // Online prices for a shopping list at the shops from shopsWithCatalog().
    // `unavailable` names the chains whose site could not be read.
    async function searchList({ items, shops }) {
        const unavailable = [];
        const perChain = await Promise.all(CHAINS.filter(c => shops[c.id]).map(async ({ id, label }) => {
            let failed = false;
            const perItem = await mapLimited(items, async item => {
                try {
                    const products = (await finders[id](item)).sort((a, b) => a.price - b.price).slice(0, MAX_PER_ITEM);
                    return products.map(p => toResult(p, item, shops[id]));
                } catch (err) {
                    failed = true;
                    return [];
                }
            });
            if (failed) unavailable.push(label);
            return perItem.flat();
        }));
        return { results: perChain.flat(), unavailable };
    }

    return { searchList };
}

// In the same shape as the flyer offers from lib/promoqui.js
function toResult(p, item, shop) {
    return {
        supermarket: { name: shop, id: shop },
        flyer: null,
        source: 'online',
        url: p.url,
        searchTerm: item,
        product: {
            id: `online-${p.url}`,
            name: p.name,
            price: p.price,
            image: p.image,
            description: p.brand,
            unit: [p.size, p.perUnit].filter(Boolean).join(' · '),
            discount: p.discount
        }
    };
}
