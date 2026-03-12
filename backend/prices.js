import axios from 'axios';
import crypto from 'crypto';

const SERPAPI_KEY = process.env.SERPAPI_KEY;
const DARAZ_APP_KEY = process.env.DARAZ_APP_KEY;
const DARAZ_APP_SECRET = process.env.DARAZ_APP_SECRET;

// ─── Google Shopping via SerpApi ─────────────────────────────────────────────
// Returns shoppable listings from Google Shopping — includes price, store, link
async function googleShoppingSearch(productName, country = 'pk', currency = 'PKR') {
  if (!SERPAPI_KEY) throw new Error('SERPAPI_KEY not set');

  const params = new URLSearchParams({
    engine: 'google_shopping',
    q: productName,
    gl: country,        // geolocation (pk = Pakistan)
    hl: 'en',
    currency: currency,
    api_key: SERPAPI_KEY,
    num: '10',
  });

  const response = await axios.get(`https://serpapi.com/search?${params}`, { timeout: 15000 });
  const results = response.data.shopping_results || [];

  return results.slice(0, 8).map(item => ({
    source: 'google_shopping',
    title: item.title,
    price: item.price,
    extracted_price: item.extracted_price,
    currency: item.currency || 'PKR',
    link: item.link,
    source_name: item.source,
    thumbnail: item.thumbnail,
    rating: item.rating,
    reviews: item.reviews,
    delivery: item.delivery,
    tag: item.tag, // e.g. "SALE", "BEST SELLER"
  }));
}

// ─── Daraz Pakistan via Open Platform API ────────────────────────────────────
// Docs: https://open.daraz.pk/doc
// Requires app_key + signing with HMAC-SHA256
function signDarazRequest(params, appSecret) {
  const sorted = Object.keys(params).sort().map(k => `${k}${params[k]}`).join('');
  return crypto.createHmac('sha256', appSecret).update(sorted).digest('hex').toUpperCase();
}

async function darazSearch(query) {
  if (!DARAZ_APP_KEY || !DARAZ_APP_SECRET) {
    throw new Error('Daraz API credentials not configured');
  }

  const timestamp = Date.now().toString();
  const params = {
    app_key: DARAZ_APP_KEY,
    timestamp,
    sign_method: 'sha256',
    q: query,
    page_size: '10',
    sort: 'salesrank', // most relevant/popular first
  };

  params.sign = signDarazRequest(params, DARAZ_APP_SECRET);

  const response = await axios.get('https://api.daraz.pk/rest/products/search', {
    params,
    timeout: 10000,
  });

  const items = response.data?.result?.products || [];
  return items.map(item => ({
    source: 'daraz',
    title: item.item_name,
    price: item.sku_price || item.price,
    extracted_price: parseFloat(String(item.sku_price || item.price || '0').replace(/[^0-9.]/g, '')),
    currency: 'PKR',
    link: item.product_url,
    source_name: 'Daraz.pk',
    thumbnail: item.main_image,
    rating: item.item_rating,
    reviews: item.review_count,
    delivery: item.shipping_fee === '0' ? 'Free shipping' : `Rs ${item.shipping_fee} shipping`,
    seller: item.seller_name,
  }));
}

// ─── Classify results into branded / local / best ─────────────────────────────
const BRANDED_KEYWORDS = [
  'ikea', 'west elm', 'pottery barn', 'cb2', 'restoration hardware', 'rh',
  'crate', 'pier 1', 'ashley', 'wayfair', 'houzz', 'article', 'joybird',
  'hay', 'muuto', 'boconcept', 'ligne roset', 'poliform', 'minotti',
];

const LOCAL_PK_KEYWORDS = [
  'daraz', 'interwood', 'habitt', 'master molty', 'service', 'liberty',
  'sheesham', 'hall road', 'gulberg', 'olx', 'local', 'pakistan', 'lahore',
  'karachi', 'islamabad', 'pk', '.pk',
];

function classifyResults(allResults) {
  const branded = [];
  const local = [];
  const international = [];

  for (const item of allResults) {
    const text = `${item.title} ${item.source_name} ${item.link}`.toLowerCase();
    const isLocal = LOCAL_PK_KEYWORDS.some(kw => text.includes(kw));
    const isBranded = BRANDED_KEYWORDS.some(kw => text.includes(kw));

    if (isLocal) local.push(item);
    else if (isBranded) branded.push(item);
    else international.push(item);
  }

  // Sort each by price
  const sortByPrice = (a, b) => (a.extracted_price || 999999) - (b.extracted_price || 999999);

  return {
    branded: [...branded, ...international].sort(sortByPrice),
    local: local.sort(sortByPrice),
    all: allResults,
  };
}

// ─── Main handler ─────────────────────────────────────────────────────────────
export async function searchPrices(req, res) {
  try {
    const { productName, exactMatchTitle } = req.body;
    const query = exactMatchTitle || productName;

    if (!query) return res.status(400).json({ error: 'productName required' });

    console.log(`[PRICES] Searching prices for: "${query}"`);

    let allResults = [];
    const errors = [];

    // 1. Google Shopping (Pakistan)
    try {
      const shopping = await googleShoppingSearch(query, 'pk', 'PKR');
      allResults.push(...shopping);
      console.log(`[PRICES] Google Shopping: ${shopping.length} results`);
    } catch (e) {
      errors.push({ source: 'google_shopping', error: e.message });
      console.warn('[PRICES] Google Shopping failed:', e.message);
    }

    // 2. Also search globally for branded options
    try {
      const globalShopping = await googleShoppingSearch(query, 'us', 'USD');
      // Mark as international
      const intl = globalShopping.map(r => ({ ...r, international: true }));
      allResults.push(...intl);
      console.log(`[PRICES] Google Shopping (global): ${globalShopping.length} results`);
    } catch (e) {
      errors.push({ source: 'google_shopping_global', error: e.message });
    }

    // 3. Daraz Pakistan
    try {
      const daraz = await darazSearch(query);
      allResults.push(...daraz);
      console.log(`[PRICES] Daraz: ${daraz.length} results`);
    } catch (e) {
      errors.push({ source: 'daraz', error: e.message });
      console.warn('[PRICES] Daraz failed:', e.message);
    }

    const classified = classifyResults(allResults);

    // Pick top options
    const topBranded = classified.branded[0] || null;
    const topLocal = classified.local[0] || null;

    // "Best" = highest-rated under median price
    const prices = allResults.map(r => r.extracted_price).filter(p => p > 0).sort((a, b) => a - b);
    const medianPrice = prices[Math.floor(prices.length / 2)] || 0;
    const affordable = allResults.filter(r => r.extracted_price > 0 && r.extracted_price <= medianPrice * 1.2);
    const topBest = affordable.sort((a, b) => (b.rating || 0) - (a.rating || 0))[0] || classified.all[0] || null;

    res.json({
      success: true,
      query,
      summary: {
        branded: topBranded,
        local: topLocal,
        best: topBest,
      },
      allResults: classified.all.slice(0, 15),
      errors: errors.length > 0 ? errors : undefined,
    });

  } catch (err) {
    console.error('[PRICES ERROR]', err.message);
    res.status(500).json({ error: err.message });
  }
}
