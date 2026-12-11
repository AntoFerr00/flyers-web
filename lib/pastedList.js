// Turns a list pasted into the shopping list into items: one per line, as
// notes apps copy them, or comma-separated on a single line.
//
// Google Keep copies checklists as "[ ] item" for items still to buy and
// "[X] item" for those already ticked off; those go to `done`, so the caller
// can leave them out. Bullets, numbering and emoji are dropped, since they
// would only get in the way of the offer search.

// "[ ]"/"[X]" from Keep, or the symbols other notes apps use
const CHECKBOX = /^(?:\[([ xX])\]|([☐□])|([☑☒✓✔✅]))\s*/u;
const BULLET = /^(?:[-*+•·–—]|\d+[.)])\s+/;
// Emoji, plus the joiners and variation selectors that build composite ones
const EMOJI = /[\p{Extended_Pictographic}‍️⃣]/gu;

function cleanItem(text) {
    return text.replace(EMOJI, '').replace(/\s+/g, ' ').trim();
}

// Returns { todo, done }: the items to buy and those ticked off, in order,
// without blanks or repeats (case ignored).
export function parsePastedList(text) {
    const lines = text.split(/\r?\n/);
    // A single line is a list only when it holds several comma-separated items
    const parts = lines.length > 1 ? lines : text.split(/[,;]/);

    const todo = [];
    const done = [];
    const seen = new Set();
    for (const part of parts) {
        let line = part.trim().replace(BULLET, '');
        let checked = false;
        const box = line.match(CHECKBOX);
        if (box) {
            checked = box[3] !== undefined || (box[1] !== undefined && box[1] !== ' ');
            line = line.slice(box[0].length);
        }

        const item = cleanItem(line);
        const key = item.toLowerCase();
        if (!item || seen.has(key)) continue;
        seen.add(key);
        (checked ? done : todo).push(item);
    }
    return { todo, done };
}

// Whether pasted text should be split into several items rather than typed
// into the field as one.
export function isPastedList(text) {
    return /\r?\n/.test(text.trim()) || parsePastedList(text).todo.length > 1;
}
