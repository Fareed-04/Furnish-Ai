import sharp from 'sharp';
import { uploadToImgur, deleteFromImgur } from './imagematch.js';
import axios from 'axios';

const SERPAPI_KEY = process.env.SERPAPI_KEY;
const GOOGLE_PLACES_KEY = process.env.GOOGLE_PLACES_KEY;
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;

// ─── Crop a region from image buffer using Sharp ──────────────────────────────
async function cropItemFromImage(imageBuffer, bbox, imgWidth, imgHeight) {
  // bbox is in % (0-100), convert to pixels
  const left = Math.max(0, Math.floor((bbox.x / 100) * imgWidth));
  const top = Math.max(0, Math.floor((bbox.y / 100) * imgHeight));
  const width = Math.min(imgWidth - left, Math.ceil((bbox.w / 100) * imgWidth));
  const height = Math.min(imgHeight - top, Math.ceil((bbox.h / 100) * imgHeight));

  // Add small padding for better matching
  const padX = Math.floor(width * 0.05);
  const padY = Math.floor(height * 0.05);
  const paddedLeft = Math.max(0, left - padX);
  const paddedTop = Math.max(0, top - padY);
  const paddedWidth = Math.min(imgWidth - paddedLeft, width + padX * 2);
  const paddedHeight = Math.min(imgHeight - paddedTop, height + padY * 2);

  const crop = await sharp(imageBuffer)
    .extract({ left: paddedLeft, top: paddedTop, width: paddedWidth, height: paddedHeight })
    .jpeg({ quality: 90 })
    .toBuffer();

  return crop;
}

// ─── Google Lens search ───────────────────────────────────────────────────────
async function lensSearch(imageUrl, searchType) {
  const params = new URLSearchParams({
    engine: 'google_lens',
    url: imageUrl,
    search_type: searchType,
    api_key: SERPAPI_KEY,
    hl: 'en',
    country: 'pk',
  });
  const res = await axios.get(`https://serpapi.com/search?${params}`, { timeout: 20000 });
  return res.data;
}

// ─── Google Shopping search ───────────────────────────────────────────────────
async function shoppingSearch(query, gl = 'pk') {
  const params = new URLSearchParams({
    engine: 'google_shopping',
    q: query,
    gl,
    hl: 'en',
    api_key: SERPAPI_KEY,
    num: '8',
  });
  const res = await axios.get(`https://serpapi.com/search?${params}`, { timeout: 15000 });
  return res.data.shopping_results || [];
}

// ─── Google Places nearby search ──────────────────────────────────────────────
async function placesNearby(lat, lng, query) {
  const body = {
    textQuery: query,
    locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 12000 } },
    maxResultCount: 5,
  };
  const fields = 'places.displayName,places.formattedAddress,places.rating,places.googleMapsUri,places.internationalPhoneNumber,places.websiteUri,places.regularOpeningHours,places.location,places.userRatingCount';

  const res = await axios.post('https://places.googleapis.com/v1/places:searchText', body, {
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': GOOGLE_PLACES_KEY,
      'X-Goog-FieldMask': fields,
    },
    timeout: 10000,
  });
  return res.data.places || [];
}

// ─── Claude AI to synthesize options ─────────────────────────────────────────
async function synthesizeOptions({ item, lensMatches, shoppingPK, shoppingGlobal, nearbyStores }) {
  const prompt = `You are a furniture shopping assistant. Based on the search results below, create 3 buying options for this furniture item.

ITEM IDENTIFIED: ${item.name} (${item.description})

EXACT LENS MATCHES (same product found online):
${JSON.stringify(lensMatches?.slice(0, 3), null, 2)}

PAKISTAN SHOPPING RESULTS:
${JSON.stringify(shoppingPK?.slice(0, 4), null, 2)}

GLOBAL SHOPPING RESULTS:
${JSON.stringify(shoppingGlobal?.slice(0, 4), null, 2)}

NEARBY PHYSICAL STORES (GPS-verified):
${JSON.stringify(nearbyStores?.slice(0, 3), null, 2)}

Create 3 options. PRIORITIZE:
1. "local" option: nearest physical store that likely stocks this OR closest price match on Daraz/local site. Use the ACTUAL nearby store name and address.
2. "branded" option: premium brand from lens/shopping results with highest quality signals
3. "best" option: best price-to-quality ratio, could be IKEA or any well-reviewed mid-range option

RESPOND ONLY WITH JSON:
{
  "branded": {
    "name": "exact product name from results",
    "brand": "brand name",
    "price": "price with currency",
    "price_pkr": estimated price in PKR as number,
    "delivery": "delivery time estimate",
    "link": "actual URL from results",
    "address": "store address or 'Online'",
    "store_name": "retailer name",
    "rating": 4.5,
    "note": "why this is the branded choice",
    "match_confidence": "exact|high|medium"
  },
  "local": {
    "name": "product name",
    "brand": "brand or store name",
    "price": "price in PKR",
    "price_pkr": number,
    "delivery": "can pickup today|1-3 days|etc",
    "link": "URL or Google Maps link",
    "address": "ACTUAL nearby store address from GPS results",
    "store_name": "store name",
    "rating": 4.1,
    "note": "why this is the local choice",
    "distance_km": distance in km from user if available,
    "match_confidence": "exact|high|medium"
  },
  "best": {
    "name": "product name",
    "brand": "brand",
    "price": "price",
    "price_pkr": number,
    "delivery": "delivery estimate",
    "link": "actual URL",
    "address": "address or Online",
    "store_name": "retailer",
    "rating": 4.5,
    "note": "why this is the best value pick",
    "match_confidence": "exact|high|medium"
  }
}`;

  const response = await axios.post(
    'https://api.anthropic.com/v1/messages',
    {
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1500,
      messages: [{ role: 'user', content: prompt }]
    },
    {
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_KEY,
        'anthropic-version': '2023-06-01',
      },
      timeout: 20000,
    }
  );

  const text = response.data.content.map(b => b.text || '').join('');
  const clean = text.replace(/```json|```/g, '').trim();
  return JSON.parse(clean);
}

// ─── Process a single item through the full pipeline ──────────────────────────
async function processItem(item, imageBuffer, imgMeta, userLat, userLng) {
  const imgurUploads = [];
  const result = {
    ...item,
    cropBase64: null,
    lensMatches: null,
    nearbyStores: null,
    options: null,
    errors: [],
  };

  // 1. Crop item from image
  let cropBuffer;
  try {
    cropBuffer = await cropItemFromImage(imageBuffer, item.bbox, imgMeta.width, imgMeta.height);
    result.cropBase64 = `data:image/jpeg;base64,${cropBuffer.toString('base64')}`;
    console.log(`  [${item.name}] Cropped: ${(cropBuffer.length / 1024).toFixed(0)}KB`);
  } catch (e) {
    result.errors.push({ step: 'crop', error: e.message });
    console.error(`  [${item.name}] Crop failed:`, e.message);
  }

  // 2. Upload crop to Imgur + run Google Lens
  let lensExact = [], lensProducts = [];
  if (cropBuffer && SERPAPI_KEY) {
    try {
      const imgur = await uploadToImgur(cropBuffer, `${item.id}_${item.name.replace(/\s+/g, '_')}.jpg`);
      imgurUploads.push(imgur.deleteHash);
      const imageUrl = imgur.url;

      // Exact matches first
      try {
        const exactData = await lensSearch(imageUrl, 'exact_matches');
        lensExact = exactData.exact_matches || [];
        console.log(`  [${item.name}] Lens exact: ${lensExact.length} matches`);
      } catch (e) {
        result.errors.push({ step: 'lens_exact', error: e.message });
      }

      // Product matches
      try {
        const prodData = await lensSearch(imageUrl, 'products');
        lensProducts = prodData.visual_matches || [];
        console.log(`  [${item.name}] Lens products: ${lensProducts.length} matches`);
      } catch (e) {
        result.errors.push({ step: 'lens_products', error: e.message });
      }

      result.lensMatches = { exact: lensExact.slice(0, 5), products: lensProducts.slice(0, 5) };

      // Cleanup Imgur async
      setTimeout(() => imgurUploads.forEach(h => deleteFromImgur(h)), 30000);

    } catch (e) {
      result.errors.push({ step: 'imgur', error: e.message });
      console.error(`  [${item.name}] Imgur failed:`, e.message);
    }
  }

  // 3. Shopping search — use lens match title if available, else search_query
  let shoppingPK = [], shoppingGlobal = [];
  if (SERPAPI_KEY) {
    const searchTerm = lensExact[0]?.title || lensProducts[0]?.title || item.search_query || item.name;
    try {
      shoppingPK = await shoppingSearch(searchTerm, 'pk');
      console.log(`  [${item.name}] Shopping PK: ${shoppingPK.length}`);
    } catch (e) {
      result.errors.push({ step: 'shopping_pk', error: e.message });
    }
    try {
      shoppingGlobal = await shoppingSearch(searchTerm, 'us');
      console.log(`  [${item.name}] Shopping Global: ${shoppingGlobal.length}`);
    } catch (e) {
      result.errors.push({ step: 'shopping_global', error: e.message });
    }
  }

  // 4. Nearby stores via Google Places
  let nearbyStores = [];
  if (userLat && userLng && GOOGLE_PLACES_KEY) {
    try {
      const query = `${item.name} ${item.category} store`;
      const places = await placesNearby(userLat, userLng, query);
      nearbyStores = places.map(p => ({
        name: p.displayName?.text,
        address: p.formattedAddress,
        phone: p.internationalPhoneNumber,
        website: p.websiteUri,
        mapsUrl: p.googleMapsUri,
        rating: p.rating,
        reviews: p.userRatingCount,
        isOpen: p.regularOpeningHours?.openNow,
        lat: p.location?.latitude,
        lng: p.location?.longitude,
      }));
      result.nearbyStores = nearbyStores;
      console.log(`  [${item.name}] Nearby stores: ${nearbyStores.length}`);
    } catch (e) {
      result.errors.push({ step: 'nearby', error: e.message });
      console.warn(`  [${item.name}] Nearby failed:`, e.message);
    }
  }

  // 5. Synthesize options with Claude
  if (ANTHROPIC_KEY) {
    try {
      result.options = await synthesizeOptions({
        item,
        lensMatches: [...lensExact, ...lensProducts],
        shoppingPK,
        shoppingGlobal,
        nearbyStores,
      });
      console.log(`  [${item.name}] Options synthesized ✓`);
    } catch (e) {
      result.errors.push({ step: 'synthesize', error: e.message });
      console.error(`  [${item.name}] Synthesis failed:`, e.message);
    }
  }

  return result;
}

// ─── Main pipeline handler ─────────────────────────────────────────────────────
export async function fullPipeline(req, res) {
  const startTime = Date.now();

  try {
    if (!req.file) return res.status(400).json({ error: 'No image uploaded' });

    const userLat = req.body.lat ? parseFloat(req.body.lat) : null;
    const userLng = req.body.lng ? parseFloat(req.body.lng) : null;
    const imageBuffer = req.file.buffer;

    console.log(`\n[PIPELINE] Starting full scan`);
    console.log(`  Image: ${req.file.originalname} (${(imageBuffer.length / 1024).toFixed(0)}KB)`);
    console.log(`  Location: ${userLat ? `${userLat.toFixed(4)}, ${userLng.toFixed(4)}` : 'not provided'}`);

    // Get image dimensions using Sharp
    const imgMeta = await sharp(imageBuffer).metadata();
    console.log(`  Dimensions: ${imgMeta.width}x${imgMeta.height}`);

    // Step 1: Scan room with Claude Vision
    const base64 = imageBuffer.toString('base64');
    const mediaType = req.file.mimetype || 'image/jpeg';

    const scanResponse = await axios.post(
      'https://api.anthropic.com/v1/messages',
      {
        model: 'claude-sonnet-4-20250514',
        max_tokens: 3000,
        system: `You are an expert furniture identification AI. Identify all furniture in room images. Return ONLY valid JSON with bounding boxes as percentages (0-100).
        Format: {"room_type":"...","items":[{"id":1,"name":"...","category":"...","style":"...","material":"...","color":"...","description":"...","search_query":"precise google search query","bbox":{"x":10,"y":20,"w":30,"h":25}}]}
        Identify 3-8 items. Focus only on furniture and significant decor.`,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
            { type: 'text', text: 'Identify all furniture. Return precise bounding boxes for cropping.' }
          ]
        }]
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': ANTHROPIC_KEY,
          'anthropic-version': '2023-06-01',
        },
        timeout: 30000,
      }
    );

    const scanText = scanResponse.data.content.map(b => b.text || '').join('');
    const scanClean = scanText.replace(/```json|```/g, '').trim();
    const scanResult = JSON.parse(scanClean);
    console.log(`[PIPELINE] Detected ${scanResult.items?.length} items: ${scanResult.items?.map(i => i.name).join(', ')}`);

    // Step 2: Process each item through the full pipeline
    // Process sequentially to avoid rate limits (can be made parallel with Promise.all if needed)
    const processedItems = [];
    for (const item of scanResult.items) {
      console.log(`\n[PIPELINE] Processing item ${item.id}/${scanResult.items.length}: ${item.name}`);
      try {
        const processed = await processItem(item, imageBuffer, imgMeta, userLat, userLng);
        processedItems.push(processed);
      } catch (e) {
        console.error(`[PIPELINE] Item ${item.name} failed:`, e.message);
        processedItems.push({ ...item, errors: [{ step: 'item_pipeline', error: e.message }] });
      }
    }

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n[PIPELINE] Complete in ${elapsed}s`);

    res.json({
      success: true,
      room_type: scanResult.room_type,
      items: processedItems,
      userLocation: userLat ? { lat: userLat, lng: userLng } : null,
      processingTimeSeconds: parseFloat(elapsed),
    });

  } catch (err) {
    console.error('[PIPELINE ERROR]', err.message);
    res.status(500).json({ error: err.message });
  }
}
