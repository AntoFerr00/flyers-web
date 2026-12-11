import { NextResponse } from 'next/server';
import { createPromoQuiClient } from '@/lib/promoqui';
import { createCatalogClient } from '@/lib/catalogs';
import { nodeHttp } from '@/lib/http/node';

// Each request gets its own PromoQui session: the position is stored in it,
// so sharing one across users would mix up their searches.
export function newPromoQuiClient() {
    return createPromoQuiClient(nodeHttp);
}

// Shared by all requests, unlike PromoQui's: it keeps no user state, only the
// downloaded catalogs
export const catalogs = createCatalogClient(nodeHttp);

export function errorResponse(message, err, status = 500) {
    if (err) console.error(message, err);
    return NextResponse.json({ error: message }, { status });
}
