import { NextResponse } from 'next/server';
import { isValidCoordinate } from '@/lib/coordinates';
import { newPromoQuiClient, catalogs, errorResponse } from '@/lib/server';
import { shopsWithCatalog } from '@/lib/catalogs';
import { searchListEverywhere } from '@/lib/shoppingSearch';
import { searchCorrected, listCorrections } from '@/lib/nameCorrection';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const itemsParam = searchParams.get('items');
    const lat = searchParams.get('lat');
    const lon = searchParams.get('lon');

    if (!itemsParam) {
        return errorResponse('Items list is required', null, 400);
    }

    if ((lat && !isValidCoordinate(lat, 90)) || (lon && !isValidCoordinate(lon, 180))) {
        return errorResponse('Invalid latitude or longitude', null, 400);
    }

    const items = itemsParam.split(',').map(i => i.trim()).filter(Boolean);
    if (items.length === 0) {
        return errorResponse('At least one item is required', null, 400);
    }

    try {
        const promoqui = newPromoQuiClient();
        // Nearby shops whose websites to search too, nearest first
        const shops = shopsWithCatalog(searchParams.getAll('shop'));
        const searchList = names => searchListEverywhere({
            promoqui,
            catalogs,
            items: names,
            lat: lat || undefined,
            lon: lon || undefined,
            shops
        });

        // exact=1 searches the names as typed, without the LLM correcting them
        if (searchParams.get('exact') === '1') {
            return NextResponse.json({ ...await searchList(items), corrections: [] });
        }

        const unavailable = new Set();
        const found = await searchCorrected(items, async names => {
            const list = await searchList(names);
            list.unavailable.forEach(site => unavailable.add(site));
            return names.map(name => list.results.filter(r => r.searchTerm === name));
        });
        // Two items can turn out to be the same product: "mozarella", "mozzarella"
        const byName = [...new Map(found.map(f => [f.name.toLowerCase(), f])).values()];
        const results = byName.flatMap(f => f.results);
        return NextResponse.json({
            results,
            summary: byName.map(f => ({ searchTerm: f.name, count: f.results.length })),
            totalFound: results.length,
            unavailable: [...unavailable],
            corrections: listCorrections(found)
        });
    } catch (err) {
        return errorResponse('Failed to search items', err);
    }
}
