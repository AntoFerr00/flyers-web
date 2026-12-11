'use client';

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Globe } from 'lucide-react';
import { fetchFlyerPages } from '@/lib/dataSource';
import { useBackButton } from '@/lib/useBackButton';

// Full-screen viewer for a shop's flyer. `shop` is { name, flyer: { url, endDate } },
// or null when closed; `page` (counted from 1) is scrolled into view once loaded.
// When the flyer has no pages, `onOpenWebsite(shopName)` is offered instead.
export default function FlyerViewer({ shop, page = null, onClose, onOpenWebsite = null }) {
    const [flyerDetails, setFlyerDetails] = useState(null);
    const [loadingDetails, setLoadingDetails] = useState(false);
    const pagesRef = useRef(null);
    const flyerUrl = shop && shop.flyer && shop.flyer.url;

    useEffect(() => {
        setFlyerDetails(null);
        if (!flyerUrl) {
            setLoadingDetails(false);
            return;
        }

        let cancelled = false;
        setLoadingDetails(true);
        fetchFlyerPages(flyerUrl)
            .then(data => { if (!cancelled) setFlyerDetails(data); })
            .catch(err => console.error(err))
            .finally(() => { if (!cancelled) setLoadingDetails(false); });
        return () => { cancelled = true; };
    }, [flyerUrl]);

    // Show the page the offer is on
    useEffect(() => {
        if (!page || !flyerDetails || !pagesRef.current) return;
        const target = pagesRef.current.querySelector(`[data-page="${page - 1}"]`);
        if (target) target.scrollIntoView({ block: 'start' });
    }, [page, flyerDetails]);

    // Close with the Escape key...
    useEffect(() => {
        if (!shop) return;

        const handleKeyDown = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [shop, onClose]);

    // ...and with Android's back button in the app
    useBackButton(!!shop, onClose);

    return (
        <AnimatePresence>
            {shop && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    onClick={onClose}
                >
                    <motion.div
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.9, opacity: 0 }}
                        className="bg-white w-full max-w-6xl max-h-[90vh] rounded-3xl overflow-hidden shadow-2xl flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-6 border-b flex justify-between alignItems-center bg-gray-50">
                            <div>
                                <h2 className="text-2xl font-bold text-gray-900">{shop.name}</h2>
                                {shop.flyer.endDate && (
                                    <p className="text-gray-500 text-sm">Valid until {new Date(shop.flyer.endDate).toLocaleDateString()}</p>
                                )}
                            </div>
                            <button
                                onClick={onClose}
                                className="p-2 hover:bg-gray-200 rounded-full transition-colors"
                            >
                                <X size={24} />
                            </button>
                        </div>

                        <div className="overflow-y-auto p-6 bg-gray-100/50 flex-1">
                            {loadingDetails ? (
                                <div className="flex flex-col items-center justify-center h-64">
                                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mb-4"></div>
                                    <p className="text-gray-500">Loading flyer pages...</p>
                                </div>
                            ) : flyerDetails && flyerDetails.pages && flyerDetails.pages.length > 0 ? (
                                <div ref={pagesRef} className="flex flex-col gap-4 items-center">
                                    {flyerDetails.pages.map((flyerPage) => (
                                        <div key={flyerPage.id} data-page={flyerPage.order} className="relative w-full max-w-4xl shadow-lg rounded-lg overflow-hidden">
                                            {/* The size keeps each page's space while it loads,
                                                so scrolling to a page lands on it */}
                                            <img
                                                src={flyerPage.image}
                                                width={flyerPage.width}
                                                height={flyerPage.height}
                                                alt={`Page ${flyerPage.order + 1}`}
                                                className="w-full h-auto"
                                                loading="lazy"
                                            />
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-20 text-gray-400">
                                    <p>No pages found for this flyer.</p>
                                    {!flyerUrl && <p className="text-xs mt-2 text-red-400">Error: Missing Flyer URL</p>}
                                    {onOpenWebsite && (
                                        <button
                                            onClick={() => onOpenWebsite(shop.name)}
                                            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm font-semibold text-blue-700 hover:bg-blue-50 transition-colors"
                                        >
                                            <Globe size={14} />
                                            Open {shop.name}'s website
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
