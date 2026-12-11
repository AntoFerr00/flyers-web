'use client';

import { Globe } from 'lucide-react';
import { openExternal } from '@/lib/dataSource';

// Marks a price read from the shop's website rather than a flyer, linking to
// the product there.
export default function OnlinePriceTag({ url }) {
    return (
        <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
                e.preventDefault();
                openExternal(url);
            }}
            title="Price from the shop's website, not from a flyer"
            className="inline-flex items-center gap-1 text-xs font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 hover:bg-sky-100 transition-colors whitespace-nowrap"
        >
            <Globe size={10} />
            Online price
        </a>
    );
}
