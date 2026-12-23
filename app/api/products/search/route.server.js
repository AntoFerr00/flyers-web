import { NextResponse } from 'next/server';
import { isValidCoordinate } from '@/lib/coordinates';
import { newPromoQuiClient, errorResponse } from '@/lib/server';
import { searchCorrected, listCorrections } from '@/lib/nameCorrection';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q');
    const lat = searchParams.get('lat');
    const lon = searchParams.get('lon');

    if (!q || !q.trim()) {
        return errorResponse('Search term is required', null, 400);
    }

    if ((lat && !isValidCoordinate(lat, 90)) || (lon && !isValidCoordinate(lon, 180))) {
        return errorResponse('Invalid latitude or longitude', null, 400);
    }

    try {
        const promoqui = newPromoQuiClient();
        const search = names => Promise.all(names.map(query =>
            promoqui.searchProducts({ query, lat: lat || undefined, lon: lon || undefined })));

        // exact=1 searches the name as typed, without the LLM correcting it
        if (searchParams.get('exact') === '1') {
            const [results] = await search([q]);
            return NextResponse.json({ results, corrections: [] });
        }
        const found = await searchCorrected([q.trim()], search);
        return NextResponse.json({ results: found[0].results, corrections: listCorrections(found) });
    } catch (err) {
        return errorResponse('Failed to search products', err);
    }
}
