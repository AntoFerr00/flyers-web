// Finds a shop's website from map data, for shops with no flyer to show:
// the nearest OpenStreetMap shop with that name, and its website tag, or else
// the chain's official website on Wikidata. Uses the same `http` function as
// lib/promoqui.js.
import { NOMINATIM_URL, getJson } from '@/lib/nominatim';

const WIKIDATA_URL = 'https://www.wikidata.org/w/api.php';
// Half the side of the box searched around the user, in degrees (about 5 km).
const SEARCH_BOX = 0.05;

function normalizeName(name) {
    return (name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, ' ').trim();
}

function toUrl(website) {
    if (!website) return null;
    const url = website.split(';')[0].trim();
    return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

function distanceSq(place, lat, lon) {
    return (Number(place.lat) - lat) ** 2 + (Number(place.lon) - lon) ** 2;
}

// Official website (Wikidata property P856) of a brand, e.g. "Q151954" for Lidl.
async function getBrandWebsite(http, wikidataId) {
    const data = await getJson(http, `${WIKIDATA_URL}?action=wbgetclaims&entity=${encodeURIComponent(wikidataId)}&property=P856&format=json`);
    const claim = ((data.claims && data.claims.P856) || [])[0];
    return claim ? toUrl(claim.mainsnak.datavalue.value) : null;
}

// Returns the website URL, or null when the map data has none.
export async function findShopWebsite(http, { name, lat, lon }) {
    lat = Number(lat);
    lon = Number(lon);
    const viewbox = [lon - SEARCH_BOX, lat + SEARCH_BOX, lon + SEARCH_BOX, lat - SEARCH_BOX].join(',');
    const places = await getJson(http, `${NOMINATIM_URL}/search?q=${encodeURIComponent(name)}&format=jsonv2&limit=10&extratags=1&viewbox=${viewbox}&bounded=1`);

    // Shops of that brand or name, nearest first. A name only counts as a
    // prefix on shops, so "Mercatò" does not match the "Mercato del Suffragio"
    // marketplace.
    const wanted = normalizeName(name);
    const matches = places
        .filter(place => {
            const tags = place.extratags || {};
            const brand = normalizeName(tags.brand);
            const placeName = normalizeName(place.name);
            return brand === wanted || placeName === wanted
                || (place.category === 'shop' && placeName.startsWith(`${wanted} `));
        })
        .sort((a, b) => distanceSq(a, lat, lon) - distanceSq(b, lat, lon));

    // Prefer the nearest store's own page over the chain's home page
    for (const keys of [['website', 'contact:website'], ['brand:website']]) {
        for (const place of matches) {
            const tags = place.extratags || {};
            const website = toUrl(keys.map(key => tags[key]).find(Boolean));
            if (website) return website;
        }
    }

    const brandIds = [...new Set(matches.map(place => (place.extratags || {})['brand:wikidata']).filter(Boolean))];
    for (const id of brandIds) {
        const website = await getBrandWebsite(http, id).catch(() => null);
        if (website) return website;
    }
    return null;
}
