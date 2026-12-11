'use client';

import { useState } from 'react';
import clsx from 'clsx';

// A shop's name, linked to the best page about it: see `openShop` in app/page.js
// (its flyer, else its website, else Google Maps). The link's own address is
// the Google Maps search, which a middle- or modifier-click still opens.
export default function ShopLink({ shop, flyer = null, onOpenShop, mapsUrl, className, children }) {
    const [busy, setBusy] = useState(false);

    const handleClick = async (e) => {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        try {
            await onOpenShop(shop, flyer);
        } finally {
            setBusy(false);
        }
    };

    return (
        <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleClick}
            aria-busy={busy}
            title={`Open ${shop}'s flyer, website or map`}
            className={clsx(className, busy && 'opacity-60 cursor-wait')}
        >
            {children}
        </a>
    );
}
