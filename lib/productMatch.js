// Tells whether a product is what a shopping list item asks for, or merely
// names it: "Grissini all'olio" is not "olio", "Tonno e verdure" for cats is
// not "tonno". Plain rules rather than the LLM, so it also runs on the phone.

// The word before the item that makes it an ingredient, flavour or extra
const INGREDIENT_AFTER = new Set([
    'al', 'allo', 'alla', 'all', 'ai', 'agli', 'alle', 'con', 'senza', 'e', 'ed', 'per', 'da',
    'gusto', 'aroma', 'sapore', 'in', 'sul', 'su', 'zero', 'no'
]);
const OF = new Set(['di', 'd', 'del', 'dello', 'della', 'dell', 'dei', 'degli', 'delle']);
// Cuts and packs that are still the product: "Filetti di tonno" is "tonno"
const FORM_OF = new Set([
    'filetto', 'filetti', 'trancio', 'tranci', 'petto', 'fetta', 'fette', 'fettine', 'cubetti', 'dadini',
    'polpa', 'cuore', 'cuori', 'rondelle', 'chicchi', 'grani', 'spicchi', 'confezione', 'pacco', 'bottiglia', 'lattina'
]);
// Products whose first word is the item but that are something else
const NOT_THE_ITEM = {
    latte: ['polvere', 'proseguimento', 'crescita', 'detergente', 'corpo', 'condensato', 'mandorla', 'cocco'],
    burro: ['arachidi', 'cacao', 'karite'],
    pasta: ['brisee', 'brise', 'sfoglia', 'frolla', 'acciughe', 'pizza', 'dentifricia', 'zucchero', 'curry', 'fillo', 'phyllo', 'salsiccia', 'fagioli', 'natalizia', 'vaso'],
    riso: ['soffiato', 'bevanda', 'gallette'],
    farina: ['lattea'],
    olio: ['corpo', 'capelli', 'motore', 'massaggio'],
    zucchero: ['velo', 'filato'],
    uova: ['cioccolato', 'pasqua', 'sorpresa', 'quaglia'],
    sale: ['lavastoviglie', 'bagno'],
    aceto: ['pulizia', 'detergente'],
    pesce: ['spada'],
    mele: ['succo'],
    cipolle: ['granuli', 'polvere', 'fritta', 'fritte'],
    aglio: ['granuli', 'polvere']
};
// Baby food is named after what is in it
const BABY_FOOD = ['omogeneizzato', 'omogeneizzati', 'omogeneizzata'];

export function words(text) {
    return (text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .split(/[^a-z0-9]+/).filter(Boolean);
}

// Italian singular and plural mostly differ in the last vowel: "mela"/"mele"
function sameWord(a, b) {
    if (a === b) return true;
    const stem = w => (w.length > 3 && /[aeiou]$/.test(w) ? w.slice(0, -1) : w);
    return a.length > 3 && b.length > 3 && stem(a) === stem(b);
}

// `headOnly` is for names without a brand in front, which start with what the
// product is: there, "Tramezzini tonno e pomodori" is not "tonno".
export function isProduct(item, name, { brand = '', headOnly = false } = {}) {
    const wanted = words(item);
    const nameWords = words(name);
    if (wanted.length === 0) return false;

    // Every word must be there, in the name or the brand ("Nutella")
    const brandWords = words(brand);
    if (!wanted.every(w => [...nameWords, ...brandWords].some(n => sameWord(w, n)))) return false;

    // An item named only by its brand: nothing more to check
    const at = nameWords.findIndex(n => sameWord(wanted[0], n));
    if (at === -1) return true;

    const excluded = [...(NOT_THE_ITEM[wanted[0]] || []), ...BABY_FOOD].filter(x => !wanted.includes(x));
    if (nameWords.some(n => excluded.includes(n))) return false;

    const before = nameWords.slice(0, at).filter(w => !/^\d/.test(w) && !brandWords.includes(w));
    if (before.length === 0) return true;
    const previous = before[before.length - 1];
    if (INGREDIENT_AFTER.has(previous)) return false;
    // "Yogurt con frutta in pezzi banana"
    if (before.includes('con')) return false;
    if (OF.has(previous)) return FORM_OF.has(before[before.length - 2]);
    return !headOnly || FORM_OF.has(previous);
}

// Whether a product names the item, as whole words, without being it. Softer
// than !isProduct: near names ("Pisellini" for "piselli") are not judged.
export function onlyMentions(item, name, options) {
    const nameWords = words(name);
    return words(item).every(w => nameWords.some(n => sameWord(w, n))) && !isProduct(item, name, options);
}
