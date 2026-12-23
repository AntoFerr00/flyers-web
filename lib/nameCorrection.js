import { chatJson } from '@/lib/llm';
import { words } from '@/lib/productMatch';

// Corrects product names before searching: "nutela" is "nutella", "milk" is
// "latte". Only the website does this, as the LLM runs on its server.
//
// The LLM only suggests a name. It is used when searching it finds more offers
// than what was typed. If what was typed names a product that exists, only a
// respelling or a translation may replace it: "milk" becomes "latte", but the
// brand "zuegg" may not become "uova".

// How long to wait for a suggestion when what was typed found offers anyway,
// and when it found none. The model can take half a minute to load the first
// time; the request goes on after the wait, so the next search finds it ready.
const WAIT_WITH_RESULTS_MS = 5000;
const WAIT_WITHOUT_RESULTS_MS = 40000;
const MAX_NAME_LENGTH = 100;
const MAX_CACHED = 1000;

// Small models do better when they first say what the product is
const REPLY = 'Reply with JSON only: {"product": "<what the shopper wants, in English>", "name": "<corrected name>"}';

const SUGGEST_PROMPT = 'You correct the name of a grocery product typed into an Italian supermarket search box.\n'
    + 'Give the name Italian supermarket flyers use for that product:\n'
    + '- fix typing and spelling mistakes, above all missing or extra double letters ("mozarella" -> "mozzarella", "tono" -> "tonno"), '
    + 'swapped letters ("marscapone" -> "mascarpone"), accents ("caffe" -> "caffè") and brand names ("nutela" -> "nutella", "cocacola" -> "coca cola")\n'
    + '- translate other languages to Italian ("milk" -> "latte", "eggs" -> "uova", "apples" -> "mele"); the name must be Italian unless it is a brand\n'
    + '- use the usual form of the name ("uovo" -> "uova", "mozzarelle" -> "mozzarella")\n'
    + '- keep every word that narrows the product ("latte senza latosio" -> "latte senza lattosio"); never add words, brands or details\n'
    + '- keep brands: never replace one with the kind of product it is ("ciobar" stays "ciobar", not "cioccolato")\n'
    + '- if the name is already correct, or you do not recognise it, repeat it unchanged\n'
    + REPLY;

// Asked only when a name found nothing: knowing that, the model spots
// mistakes it otherwise takes for correct names
const RETRY_PROMPT = 'A search for a grocery product on an Italian supermarket flyer site found nothing, so the name is probably misspelled.\n'
    + 'Work out which food, drink, household product or brand sold in Italian supermarkets the shopper meant: the closest in spelling and sound.\n'
    + 'Watch for a missing or extra double letter, swapped letters and brands written as they sound.\n'
    + 'If nothing is close, repeat the name unchanged.\n'
    + REPLY;

// Asked before a suggestion replaces a name that some product has
const TRANSLATION_PROMPT = 'Tell whether a word typed by a shopper is the translation of an Italian grocery name in another language, such as English, French, German or Spanish.\n'
    + '"milk" is a translation of "latte". A brand is not a translation of the product it sells: "ciobar" is not a translation of "cioccolato".\n'
    + 'Reply with JSON only: {"language": "<language of the typed word, or brand>", "translation": true|false}';

const replies = new Map();

// The LLM's JSON reply, or null when it cannot be reached
function ask(prompt, question) {
    const key = `${prompt}|${question.toLowerCase()}`;
    if (!replies.has(key)) {
        if (replies.size >= MAX_CACHED) replies.delete(replies.keys().next().value);
        replies.set(key, chatJson([
            { role: 'system', content: prompt },
            { role: 'user', content: question }
        ]).catch(err => {
            replies.delete(key); // so the next search asks again
            console.warn(`No AI reply to ${question}:`, err.message);
            return null;
        }));
    }
    return replies.get(key);
}

async function suggestName(typed, prompt) {
    const reply = await ask(prompt, `Product: ${JSON.stringify(typed)}`);
    const name = reply && typeof reply.name === 'string' ? reply.name.trim() : '';
    return name && name.length <= MAX_NAME_LENGTH ? name : null;
}

function within(promise, ms) {
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(resolve, ms, null); });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

// Whether two names differ by a few letters only (Levenshtein distance)
function isRespelling(a, b) {
    const [x, y] = [words(a).join(''), words(b).join('')];
    let row = Array.from({ length: y.length + 1 }, (_, j) => j);
    for (let i = 1; i <= x.length; i++) {
        const next = [i];
        for (let j = 1; j <= y.length; j++) {
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
        }
        row = next;
    }
    return row[y.length] <= Math.max(1, Math.floor(x.length / 4));
}

async function isTranslation(typed, italian) {
    const question = `Typed: ${JSON.stringify(typed)}\nItalian: ${JSON.stringify(italian)}`;
    const reply = await within(ask(TRANSLATION_PROMPT, question), WAIT_WITH_RESULTS_MS);
    return reply?.translation === true;
}

// Whether some product found has every typed word in its name or brand
function isNamed(typed, results) {
    return results.some(({ product }) => {
        const nameWords = words(`${product.name} ${product.description}`);
        return words(typed).every(w => nameWords.includes(w));
    });
}

async function mayReplace({ typed, results }, name) {
    if (!name || sameName(name, typed)) return false;
    return isRespelling(typed, name) || !isNamed(typed, results) || isTranslation(typed, name);
}

// Searches every item, correcting its name where that finds more offers.
// `search(names)` resolves to one list of results per name, in order.
// Resolves to one { typed, name, results } per item; `name` is what was searched.
export async function searchCorrected(items, search) {
    // The LLM works while what was typed is being searched
    const suggested = items.map(item => suggestName(item, SUGGEST_PROMPT));
    const typedResults = await search(items);
    let found = items.map((item, i) => ({ typed: item, name: item, results: typedResults[i] }));

    found = await tryNames(found, search, await Promise.all(found.map((f, i) =>
        within(suggested[i], f.results.length > 0 ? WAIT_WITH_RESULTS_MS : WAIT_WITHOUT_RESULTS_MS))));

    // Ask again about names that found nothing, unless the LLM did not answer
    const answered = await Promise.all(suggested.map(s => within(s, 0)));
    return tryNames(found, search, await Promise.all(found.map((f, i) =>
        f.results.length === 0 && answered[i] ? within(suggestName(f.typed, RETRY_PROMPT), WAIT_WITHOUT_RESULTS_MS) : null)));
}

// Searches names[i] for found[i], keeping it if it finds more than before
async function tryNames(found, search, names) {
    const allowed = await Promise.all(found.map((f, i) => mayReplace(f, names[i])));
    const changed = names.map((name, index) => ({ index, name })).filter(({ index }) => allowed[index]);
    if (changed.length === 0) return found;

    const results = await search(changed.map(c => c.name));
    const updated = [...found];
    changed.forEach(({ index, name }, i) => {
        if (results[i].length > found[index].results.length) updated[index] = { ...found[index], name, results: results[i] };
    });
    return updated;
}

// The corrections made, for the page to show
export function listCorrections(found) {
    return found.filter(f => f.name !== f.typed).map(f => ({ from: f.typed, to: f.name }));
}
