import { NextResponse } from 'next/server';
import { isValidLatLon } from '@/lib/coordinates';
import { findShopWebsite } from '@/lib/shopWebsite';
import { nodeHttp } from '@/lib/http/node';
import { errorResponse } from '@/lib/server';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const name = (searchParams.get('name') || '').trim();
    const lat = searchParams.get('lat');
    const lon = searchParams.get('lon');

    if (!name) {
        return errorResponse('Shop name is required', null, 400);
    }

    if (!isValidLatLon(lat, lon)) {
        return errorResponse('Invalid latitude or longitude', null, 400);
    }

    try {
        return NextResponse.json({ url: await findShopWebsite(nodeHttp, { name, lat, lon }) });
    } catch (err) {
        return errorResponse('Failed to look up the shop website', err);
    }
}
