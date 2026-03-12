import axios from 'axios';

const GOOGLE_PLACES_KEY = process.env.GOOGLE_PLACES_KEY;

// ─── Place types relevant to furniture shopping ──────────────────────────────
// Google Places types: https://developers.google.com/maps/documentation/places/web-service/place-types
const FURNITURE_PLACE_TYPES = [
  'furniture_store',
  'home_goods_store',
  'interior_design_store', // available in Places API (New)
  'lighting_store',
];

// ─── Search nearby stores using Places API (New) ─────────────────────────────
// POST https://places.googleapis.com/v1/places:searchNearby
// Docs: https://developers.google.com/maps/documentation/places/web-service/nearby-search
async function nearbySearch(lat, lng, placeTypes, radius = 10000) {
  if (!GOOGLE_PLACES_KEY) throw new Error('GOOGLE_PLACES_KEY not set');

  const body = {
    includedTypes: placeTypes,
    maxResultCount: 10,
    locationRestriction: {
      circle: {
        center: { latitude: lat, longitude: lng },
        radius: radius
      }
    }
  };

  const fields = [
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.rating',
    'places.userRatingCount',
    'places.regularOpeningHours',
    'places.internationalPhoneNumber',
    'places.websiteUri',
    'places.googleMapsUri',
    'places.priceLevel',
    'places.location',
    'places.photos',
  ].join(',');

  const response = await axios.post(
    'https://places.googleapis.com/v1/places:searchNearby',
    body,
    {
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': GOOGLE_PLACES_KEY,
        'X-Goog-FieldMask': fields,
      },
      timeout: 10000
    }
  );

  return response.data.places || [];
}

// ─── Text search for specific store/brand near user ──────────────────────────
// POST https://places.googleapis.com/v1/places:searchText
async function textSearch(query, lat, lng, radius = 15000) {
  if (!GOOGLE_PLACES_KEY) throw new Error('GOOGLE_PLACES_KEY not set');

  const body = {
    textQuery: query,
    locationBias: {
      circle: {
        center: { latitude: lat, longitude: lng },
        radius: radius
      }
    },
    maxResultCount: 5,
  };

  const fields = [
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.rating',
    'places.userRatingCount',
    'places.regularOpeningHours',
    'places.internationalPhoneNumber',
    'places.websiteUri',
    'places.googleMapsUri',
    'places.priceLevel',
    'places.location',
  ].join(',');

  const response = await axios.post(
    'https://places.googleapis.com/v1/places:searchText',
    body,
    {
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': GOOGLE_PLACES_KEY,
        'X-Goog-FieldMask': fields,
      },
      timeout: 10000
    }
  );

  return response.data.places || [];
}

// ─── Calculate distance between two GPS points (Haversine) ───────────────────
function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
    * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ─── Format a Place API result into clean object ──────────────────────────────
function formatPlace(place, userLat, userLng) {
  const storeLat = place.location?.latitude;
  const storeLng = place.location?.longitude;
  const distance = storeLat && storeLng
    ? distanceKm(userLat, userLng, storeLat, storeLng)
    : null;

  const priceLabels = { PRICE_LEVEL_FREE: 'Free', PRICE_LEVEL_INEXPENSIVE: '$', PRICE_LEVEL_MODERATE: '$$', PRICE_LEVEL_EXPENSIVE: '$$$', PRICE_LEVEL_VERY_EXPENSIVE: '$$$$' };

  return {
    id: place.id,
    name: place.displayName?.text || 'Unknown Store',
    address: place.formattedAddress || '',
    phone: place.internationalPhoneNumber || null,
    website: place.websiteUri || null,
    mapsUrl: place.googleMapsUri || null,
    rating: place.rating || null,
    reviewCount: place.userRatingCount || 0,
    priceLevel: priceLabels[place.priceLevel] || null,
    isOpen: place.regularOpeningHours?.openNow ?? null,
    openingHours: place.regularOpeningHours?.weekdayDescriptions || [],
    distanceKm: distance ? Math.round(distance * 10) / 10 : null,
    coords: storeLat ? { lat: storeLat, lng: storeLng } : null,
  };
}

// ─── Main handler ─────────────────────────────────────────────────────────────
export async function findNearbyStores(req, res) {
  try {
    const { lat, lng, query, category } = req.body;
    if (!lat || !lng) return res.status(400).json({ error: 'lat and lng required' });

    console.log(`[NEARBY] Searching near (${lat.toFixed(4)}, ${lng.toFixed(4)}) for: "${query || category}"`);

    const storeMap = new Map(); // deduplicate by place ID

    // 1. Generic nearby furniture stores (always run)
    try {
      const generic = await nearbySearch(lat, lng, FURNITURE_PLACE_TYPES, 10000);
      generic.forEach(p => storeMap.set(p.id, formatPlace(p, lat, lng)));
      console.log(`[NEARBY] Generic search: ${generic.length} stores`);
    } catch (e) {
      console.warn('[NEARBY] Generic search failed:', e.message);
    }

    // 2. Specific product/category text search
    if (query || category) {
      try {
        const specific = await textSearch(`${query || category} furniture store`, lat, lng);
        specific.forEach(p => storeMap.set(p.id, formatPlace(p, lat, lng)));
        console.log(`[NEARBY] Specific search: ${specific.length} stores`);
      } catch (e) {
        console.warn('[NEARBY] Specific search failed:', e.message);
      }
    }

    // Sort by: distance, then rating
    const stores = Array.from(storeMap.values())
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) {
          return a.distanceKm - b.distanceKm;
        }
        return (b.rating || 0) - (a.rating || 0);
      })
      .slice(0, 8); // top 8

    console.log(`[NEARBY] Returning ${stores.length} unique stores`);
    res.json({ success: true, stores, userLocation: { lat, lng } });

  } catch (err) {
    console.error('[NEARBY ERROR]', err.message);
    res.status(500).json({ error: err.message });
  }
}
