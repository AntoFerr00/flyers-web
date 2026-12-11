'use client';

import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Calendar } from 'lucide-react';
import FlyerViewer from '@/components/FlyerViewer';

export default function FlyerGrid({ supermarkets, onOpenWebsite }) {
    const [selectedSupermarket, setSelectedSupermarket] = useState(null);
    const closeViewer = useCallback(() => setSelectedSupermarket(null), []);

    if (!supermarkets || supermarkets.length === 0) {
        return (
            <div className="text-center py-20 text-gray-400">
                <p>No supermarkets found nearby.</p>
            </div>
        );
    }

    return (
        <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 p-4">
                {supermarkets.map((sm, index) => (
                    <motion.div
                        key={sm.id}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.1 }}
                        className="bg-white rounded-2xl shadow-sm hover:shadow-xl transition-all duration-300 border border-gray-100 overflow-hidden cursor-pointer group"
                        // Some shops have their flyer on another site only
                        onClick={() => (sm.flyer.url ? setSelectedSupermarket(sm) : onOpenWebsite(sm.name))}
                    >
                        <div
                            className="h-32 flex items-center justify-center relative overflow-hidden"
                            style={{ backgroundColor: sm.color || '#eee' }}
                        >
                            {sm.logo ? (
                                <img src={sm.logo} alt={sm.name} className="h-full w-full object-contain p-8" />
                            ) : (
                                <h3 className="text-3xl font-black text-white tracking-tighter drop-shadow-md z-10 relative">
                                    {sm.name}
                                </h3>
                            )}
                            <div className="absolute inset-0 bg-black/10 group-hover:bg-black/0 transition-colors" />
                        </div>

                        <div className="p-5">
                            <div className="flex justify-between items-start mb-4">
                                <div>
                                    <p className="text-sm text-gray-500 font-medium">{sm.address}</p>
                                    <div className="flex items-center gap-1 text-xs text-green-600 mt-1">
                                        <Calendar size={12} />
                                        <span>Valid until {new Date(sm.flyer.endDate).toLocaleDateString()}</span>
                                    </div>
                                </div>
                            </div>

                            <button className="w-full py-2 bg-gray-50 text-gray-700 font-semibold rounded-lg group-hover:bg-blue-600 group-hover:text-white transition-all">
                                {sm.flyer.url ? 'View Flyer' : 'Open Website'}
                            </button>
                        </div>
                    </motion.div>
                ))}
            </div>

            <FlyerViewer shop={selectedSupermarket} onClose={closeViewer} onOpenWebsite={onOpenWebsite} />
        </>
    );
}
