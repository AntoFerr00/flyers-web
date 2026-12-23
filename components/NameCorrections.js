import { Sparkles } from 'lucide-react';

// Says which product names the AI corrected, and lets the user undo it
export default function NameCorrections({ corrections, onSearchExact }) {
    if (corrections.length === 0) return null;
    return (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-6 px-4 py-3 bg-violet-50 border border-violet-100 rounded-xl text-sm text-gray-700">
            <Sparkles size={16} className="text-violet-600 flex-shrink-0" />
            <span>Showing results for</span>
            {corrections.map(({ from, to }) => (
                <span key={from}>
                    <strong>{to}</strong> <span className="text-gray-500 line-through">{from}</span>
                </span>
            ))}
            <button onClick={onSearchExact} className="font-semibold text-violet-700 hover:underline">
                Search exactly what I typed
            </button>
        </div>
    );
}
