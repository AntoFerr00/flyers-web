import { NextResponse } from 'next/server';
import { chat, chatJson, llmConfig } from '@/lib/llm';
import { buildPlan } from '@/lib/shoppingPlan';

const MAX_ITEMS = 30;
const MAX_OFFERS = 3000;
// Distinct product names per item shown to the LLM, cheapest first
const MAX_CANDIDATES = 20;

// Body: { items: string[], offers: [{ item, shop, distance, name, price, description, discount, image, source, url, unit }] }
// with the offers the shopping list search found near the user.
export async function POST(request) {
    let body;
    try {
        body = await request.json();
    } catch (e) {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const items = parseItems(body && body.items);
    const offers = parseOffers(body && body.offers, items);
    if (!items) {
        return NextResponse.json({ error: `Between 1 and ${MAX_ITEMS} items are required` }, { status: 400 });
    }
    if (!offers) {
        return NextResponse.json({ error: `Offers must be a list of at most ${MAX_OFFERS} priced offers` }, { status: 400 });
    }

    const config = llmConfig();
    const errors = [];

    // 1. The LLM drops offers that are not really the item (e.g. "cioccolato al
    //    latte" for "latte"). If it fails, every offer found for the item is kept.
    const offersByItem = {};
    const excluded = {};
    await Promise.all(items.map(async item => {
        const candidates = offers.filter(o => o.item === item);
        try {
            offersByItem[item] = await matchOffers(item, candidates, request.signal);
        } catch (e) {
            errors.push(`Matching "${item}": ${e.message}`);
            offersByItem[item] = candidates;
        }
        excluded[item] = candidates.length - offersByItem[item].length;
    }));

    // 2. Prices, route and totals are computed, not generated
    const plan = buildPlan(items, offersByItem);

    // 3. The LLM explains the route in a few sentences
    let summary = null;
    const llmReachable = errors.length < items.length;
    if (llmReachable && plan.stops.length > 0) {
        try {
            summary = await summarizePlan(plan, request.signal);
        } catch (e) {
            errors.push(`Summary: ${e.message}`);
        }
    }

    return NextResponse.json({
        ...plan,
        excluded,
        llm: { model: config.model, available: llmReachable, summary, errors }
    });
}

function parseItems(value) {
    if (!Array.isArray(value)) return null;
    const items = [...new Set(value.filter(i => typeof i === 'string').map(i => i.trim().slice(0, 100)).filter(Boolean))];
    return items.length > 0 && items.length <= MAX_ITEMS ? items : null;
}

function parseOffers(value, items) {
    if (!Array.isArray(value) || value.length > MAX_OFFERS || !items) return null;
    const text = (v) => (typeof v === 'string' ? v.slice(0, 300) : '');
    return value
        .filter(o => o && items.includes(o.item) && typeof o.shop === 'string' && o.shop && typeof o.name === 'string'
            && Number.isFinite(o.price) && o.price > 0)
        .map(o => ({
            item: o.item,
            shop: text(o.shop),
            distance: Number.isFinite(o.distance) ? o.distance : null,
            name: text(o.name),
            price: o.price,
            description: text(o.description),
            discount: text(o.discount) || null,
            image: text(o.image) || null,
            source: o.source === 'online' && /^https:\/\//.test(o.url) ? 'online' : 'flyer',
            url: text(o.url) || null,
            unit: text(o.unit)
        }));
}

async function matchOffers(item, offers, signal) {
    if (offers.length === 0) return [];

    // The LLM judges product names; offers sharing a name share the verdict
    const cheapestByName = new Map();
    for (const o of offers) {
        const key = `${o.name} ${o.description}`.trim();
        cheapestByName.set(key, Math.min(cheapestByName.get(key) ?? Infinity, o.price));
    }
    const candidates = [...cheapestByName.entries()]
        .sort((a, b) => a[1] - b[1])
        .slice(0, MAX_CANDIDATES)
        .map(([name]) => name);

    const reply = await chatJson([
        {
            role: 'system',
            // Small models need the examples, and judge far better when they first
            // name what each product is than when asked for a list of matches
            content: 'You check Italian supermarket offers against one item of a shopping list.\n'
                + 'An offer matches only if it IS that product: any brand, size, pack or variant of it is fine.\n'
                + 'It does NOT match if it is a different product that merely contains the item or names it, such as:\n'
                + '- a ready meal, sauce, snack or sweet made with it ("Fagioli e tonno" is not "tonno", '
                + '"Biscotti al latte" is not "latte", "Cuor di pane" snacks are not "pane")\n'
                + '- a flavour ("Cioccolato al latte", "Gelato al caffè")\n'
                + '- equipment or accessories ("Macchina caffè", "Portauova")\n'
                + 'Cuts, preparations and types of the product still match: "Filetti di tonno" and "Tonno all\'olio" are "tonno", '
                + '"Filone" and "Pane carasau" are "pane", "Latte UHT" and "Latte senza lattosio" are "latte".\n'
                + 'Judge every offer separately. Reply with JSON only, one entry per offer in order: '
                + '{"offers": [{"n": 1, "product": "<what the product actually is, in 2-4 words>", "match": true|false}, ...]}'
        },
        {
            role: 'user',
            content: `Shopping list item: "${item}"\n\nOffers:\n${candidates.map((name, i) => `${i + 1}. ${name}`).join('\n')}`
        }
    ], signal);

    if (!reply || !Array.isArray(reply.offers)) throw new Error(`LLM reply had no "offers" list: ${JSON.stringify(reply).slice(0, 120)}`);
    const kept = new Set(reply.offers
        .filter(v => v && (v.match === true || v.match === 'true'))
        .map(v => Number(v.n))
        .filter(n => Number.isInteger(n) && n >= 1 && n <= candidates.length)
        .map(n => candidates[n - 1]));
    return offers.filter(o => kept.has(`${o.name} ${o.description}`.trim()));
}

async function summarizePlan(plan, signal) {
    const euro = (value) => `€${value.toFixed(2)}`;
    const km = (value) => (value === null ? 'distance unknown' : value < 1 ? `${Math.round(value * 1000)} m` : `${value.toFixed(1)} km`);

    const lines = plan.stops.map((stop, i) => {
        const products = stop.items.map(p => `${p.item}: ${p.name} ${euro(p.price)}`).join('; ');
        const skip = stop.skipCost === null
            ? 'cannot be skipped, some items are not sold at the other stops'
            : `skipping it and buying these items at the other stops would cost ${euro(stop.skipCost)} more`;
        return `${i + 1}. ${stop.shop} (${km(stop.distance)}): ${products}. Subtotal ${euro(stop.subtotal)}; ${skip}.`;
    });
    lines.push(`Route total: ${euro(plan.total)}.`);
    if (plan.bestSingleShop) {
        lines.push(`Buying everything at the single cheapest shop, ${plan.bestSingleShop.shop}, would cost ${euro(plan.bestSingleShop.total)} (${euro(plan.savings)} more than the route).`);
    } else {
        lines.push('No single shop sells every item.');
    }
    if (plan.missing.length > 0) lines.push(`Not found near the user: ${plan.missing.join(', ')}.`);

    const reply = await chat([
        {
            role: 'system',
            content: 'You help someone plan a grocery shopping trip across several shops. '
                + 'Write 2 to 4 short, practical sentences in English: which shops to visit and what to buy where, '
                + 'and whether a stop is worth skipping because it saves very little. '
                + 'Use only the shops, products and amounts given; never compute or invent other numbers. '
                + 'Reply with the sentences only, as plain text without formatting.'
        },
        { role: 'user', content: lines.join('\n') }
    ], signal);

    const summary = reply.replace(/[*#`]/g, '').trim();
    if (!summary) throw new Error('LLM reply was empty');
    return summary;
}
