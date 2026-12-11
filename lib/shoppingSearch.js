import { onlyMentions } from '@/lib/productMatch';

// Searches a shopping list in the flyers and on the websites of the shops
// nearby. `shops` comes from shopsWithCatalog() in lib/catalogs.js.
export async function searchListEverywhere({ promoqui, catalogs, items, lat, lon, shops }) {
    const [flyers, online] = await Promise.all([
        promoqui.searchShoppingList({ items, lat, lon }),
        catalogs.searchList({ items, shops })
    ]);

    // The cheapest match must be the item itself, not something made with it
    const fromFlyers = flyers.results.filter(r =>
        !onlyMentions(r.searchTerm, r.product.name, { brand: r.product.description }));

    const results = [...fromFlyers, ...online.results];
    return {
        results,
        summary: items.map(item => ({
            searchTerm: item,
            count: results.filter(r => r.searchTerm === item).length
        })),
        totalFound: results.length,
        unavailable: online.unavailable
    };
}
