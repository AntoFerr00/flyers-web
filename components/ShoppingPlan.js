'use client';

import { Sparkles, Store, Navigation, ExternalLink, AlertTriangle, RotateCcw, PiggyBank } from 'lucide-react';
import ShopLink from '@/components/ShopLink';
import OnlinePriceTag from '@/components/OnlinePriceTag';

const euro = (value) => `€${value.toFixed(2)}`;

export default function ShoppingPlan({ plan, loading, error, onRetry, formatDistance, getGoogleMapsUrl, onOpenShop }) {
    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-20">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-violet-600 mb-4"></div>
                <p className="text-gray-500 font-medium">Planning your route with the local AI...</p>
                <p className="text-gray-400 text-sm mt-1">The first request can take a while as the model loads</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center">
                <p className="text-red-700 font-semibold">Could not plan the route</p>
                <p className="text-red-600 text-sm mt-1">{error}</p>
                <button
                    onClick={onRetry}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-red-200 rounded-lg text-sm font-semibold text-red-700 hover:bg-red-100 transition-colors"
                >
                    <RotateCcw size={14} />
                    Try again
                </button>
            </div>
        );
    }

    if (!plan) return null;

    const { stops, missing, total, bestSingleShop, savings, excluded, llm } = plan;
    const excludedCount = Object.values(excluded || {}).reduce((sum, n) => sum + n, 0);

    return (
        <div className="space-y-5">
            {/* Totals */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                    <p className="text-sm text-gray-500 font-medium">
                        Cheapest price for every item, {stops.length} {stops.length === 1 ? 'shop' : 'shops'} to visit
                    </p>
                    <p className="text-3xl font-black text-violet-600">{euro(total)}</p>
                </div>
                {bestSingleShop && savings > 0 && (
                    <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
                        <PiggyBank size={20} className="text-emerald-600" />
                        <p className="text-sm text-emerald-800">
                            <span className="font-bold">{euro(savings)} less</span> than buying everything at {bestSingleShop.shop} ({euro(bestSingleShop.total)})
                        </p>
                    </div>
                )}
            </div>

            {/* AI advice */}
            {llm.available ? (
                <div className="bg-gradient-to-r from-violet-50 to-indigo-50 border border-violet-100 rounded-2xl p-5">
                    <div className="flex items-center gap-2 mb-2">
                        <Sparkles size={16} className="text-violet-600" />
                        <span className="text-xs font-bold text-violet-600 uppercase tracking-wider">AI advice</span>
                        <span className="text-xs text-violet-400">{llm.model}</span>
                    </div>
                    {llm.summary && <p className="text-gray-700 text-sm leading-relaxed">{llm.summary}</p>}
                    {excludedCount > 0 && (
                        <p className="text-xs text-gray-500 mt-2">
                            Ignored {excludedCount} {excludedCount === 1 ? 'offer that was' : 'offers that were'} not really on your list (e.g. a flavour or ingredient).
                        </p>
                    )}
                </div>
            ) : (
                <div className="flex gap-3 bg-amber-50 border border-amber-200 rounded-2xl p-4">
                    <AlertTriangle size={18} className="text-amber-600 flex-shrink-0 mt-0.5" />
                    <div className="text-sm text-amber-800">
                        {/* No model at all means the Android app, which has no server to run one */}
                        <p className="font-semibold">{llm.model ? 'The AI model could not be reached' : 'Planned without AI'}</p>
                        <p className="mt-0.5">
                            The route uses every offer found, so some may not be the exact product.
                            {llm.model
                                ? <> Start Ollama with <code className="bg-amber-100 px-1 rounded">{llm.model}</code> or set LLM_BASE_URL and LLM_MODEL.</>
                                : ' AI matching is available on the website, where the model runs on the server.'}
                        </p>
                        {llm.errors.length > 0 && <p className="mt-1 text-xs text-amber-700 break-words">{llm.errors[0]}</p>}
                    </div>
                </div>
            )}

            {missing.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-gray-500 font-medium">Not found nearby:</span>
                    {missing.map(item => (
                        <span key={item} className="text-xs font-medium px-2.5 py-1 rounded-full bg-red-50 text-red-600 border border-red-200">{item}</span>
                    ))}
                </div>
            )}

            {/* Stops, nearest first */}
            <ol className="space-y-4">
                {stops.map((stop, idx) => (
                    <li key={stop.shop} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                        <div className="p-4 bg-gradient-to-r from-violet-50 to-purple-50 border-b border-violet-100 flex items-center justify-between gap-3">
                            <ShopLink
                                shop={stop.shop}
                                onOpenShop={onOpenShop}
                                mapsUrl={getGoogleMapsUrl(stop.shop)}
                                className="flex items-center gap-3 hover:opacity-80 transition-opacity min-w-0"
                            >
                                <span className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 text-white font-bold text-sm flex items-center justify-center">
                                    {idx + 1}
                                </span>
                                <div className="min-w-0">
                                    <h3 className="font-bold text-gray-800 flex items-center gap-1 truncate">
                                        <Store size={14} className="text-violet-500 flex-shrink-0" />
                                        {stop.shop}
                                        <ExternalLink size={12} className="text-gray-400 flex-shrink-0" />
                                    </h3>
                                    {stop.distance !== null && (
                                        <span className="text-xs text-emerald-600 font-medium flex items-center gap-0.5">
                                            <Navigation size={10} />
                                            {formatDistance(stop.distance)}
                                        </span>
                                    )}
                                </div>
                            </ShopLink>
                            <span className="text-lg font-black text-violet-600 whitespace-nowrap">{euro(stop.subtotal)}</span>
                        </div>

                        <div className="p-4 space-y-2.5">
                            {stop.items.map(pick => (
                                <div key={pick.item} className="flex items-center justify-between py-1.5 border-b border-gray-50 last:border-0">
                                    <div className="flex-1 min-w-0">
                                        <span className="text-xs font-bold text-violet-500 uppercase tracking-wider">{pick.item}</span>
                                        <p className="text-sm text-gray-700 font-medium truncate">{pick.name}</p>
                                        {pick.source === 'online' && (
                                            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-400">
                                                <OnlinePriceTag url={pick.url} />
                                                <span className="truncate">{pick.unit}</span>
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2 ml-3">
                                        {pick.discount && (
                                            <span className="bg-red-100 text-red-600 text-xs font-bold px-1.5 py-0.5 rounded">{pick.discount}</span>
                                        )}
                                        <span className="text-sm font-bold text-gray-800 whitespace-nowrap">{euro(pick.price)}</span>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {stops.length > 1 && (
                            <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-100 text-xs text-gray-500">
                                {stop.skipCost === null
                                    ? 'Not all of these items are sold at your other stops.'
                                    : `Skipping this stop: ${euro(stop.skipCost)} more at your other stops.`}
                            </div>
                        )}
                    </li>
                ))}
            </ol>
        </div>
    );
}
