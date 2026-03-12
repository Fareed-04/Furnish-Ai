import axios from 'axios';
import FormData from 'form-data';

const SERPAPI_KEY = process.env.SERPAPI_KEY;
const IMGUR_CLIENT_ID = process.env.IMGUR_CLIENT_ID;

// ─── Upload image buffer to Imgur → get public URL ──────────────────────────
// Google Lens requires a publicly accessible URL, not base64.
// Imgur free tier is generous (12,500 uploads/month anonymous).
export async function uploadToImgur(imageBuffer, filename = 'crop.jpg') {
  if (!IMGUR_CLIENT_ID) throw new Error('IMGUR_CLIENT_ID not set');

  const form = new FormData();
  form.append('image', imageBuffer.toString('base64'));
  form.append('type', 'base64');
  form.append('name', filename);

  const response = await axios.post('https://api.imgur.com/3/image', form, {
    headers: {
      Authorization: `Client-ID ${IMGUR_CLIENT_ID}`,
      ...form.getHeaders()
    },
    timeout: 15000
  });

  if (!response.data.success) throw new Error('Imgur upload failed');
  const url = response.data.data.link;
  const deleteHash = response.data.data.deletehash; // Save this to clean up later
  console.log(`[IMGUR] Uploaded: ${url}`);
  return { url, deleteHash };
}

// ─── Delete from Imgur after we're done (cleanup) ───────────────────────────
export async function deleteFromImgur(deleteHash) {
  try {
    await axios.delete(`https://api.imgur.com/3/image/${deleteHash}`, {
      headers: { Authorization: `Client-ID ${IMGUR_CLIENT_ID}` }
    });
  } catch (e) {
    // Non-critical, ignore
  }
}

// ─── Google Lens search via SerpApi ─────────────────────────────────────────
// search_type options:
//   "exact_matches"   → finds the EXACT same product (what we want first)
//   "products"        → shoppable listings with prices
//   "visual_matches"  → visually similar items (fallback)
async function googleLensSearch(imageUrl, searchType = 'exact_matches') {
  if (!SERPAPI_KEY) throw new Error('SERPAPI_KEY not set');

  const params = new URLSearchParams({
    engine: 'google_lens',
    url: imageUrl,
    search_type: searchType,
    api_key: SERPAPI_KEY,
    hl: 'en',
    country: 'pk', // Pakistan first
  });

  const response = await axios.get(`https://serpapi.com/search?${params}`, { timeout: 20000 });
  return response.data;
}

// ─── Main image match handler ────────────────────────────────────────────────
export async function matchImage(req, res) {
  try {
    const { imageBase64, itemName, itemDescription, searchQuery } = req.body;
    if (!imageBase64) return res.status(400).json({ error: 'imageBase64 required' });

    console.log(`[MATCH] Matching: "${itemName}"`);

    // Convert base64 to buffer for upload
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
    const imageBuffer = Buffer.from(base64Data, 'base64');

    // Step 1: Upload crop to Imgur
    let imgurData;
    try {
      imgurData = await uploadToImgur(imageBuffer, `${itemName.replace(/\s+/g, '_')}.jpg`);
    } catch (uploadErr) {
      console.error('[MATCH] Imgur upload failed:', uploadErr.message);
      return res.status(503).json({ error: 'Image upload failed', detail: uploadErr.message });
    }

    const imageUrl = imgurData.url;
    const results = { itemName, imageUrl, matches: [] };

    // Step 2: Try exact_matches first (95%+ same product)
    try {
      const exactData = await googleLensSearch(imageUrl, 'exact_matches');
      if (exactData.exact_matches?.length > 0) {
        results.exactMatches = exactData.exact_matches.slice(0, 5).map(m => ({
          matchType: 'exact',
          title: m.title,
          source: m.source,
          link: m.link,
          thumbnail: m.thumbnail,
          price: m.price?.extracted_value
            ? { value: m.price.extracted_value, currency: m.price.currency, text: m.price.value }
            : null,
        }));
        console.log(`[MATCH] Found ${results.exactMatches.length} exact matches`);
      }
    } catch (e) {
      console.warn('[MATCH] exact_matches failed:', e.message);
    }

    // Step 3: Always also get shoppable products with prices
    try {
      const productData = await googleLensSearch(imageUrl, 'products');
      if (productData.visual_matches?.length > 0) {
        results.productMatches = productData.visual_matches.slice(0, 8).map(m => ({
          matchType: 'product',
          title: m.title,
          source: m.source,
          link: m.link,
          thumbnail: m.thumbnail,
          price: m.price?.extracted_value
            ? { value: m.price.extracted_value, currency: m.price.currency, text: m.price.value }
            : null,
          rating: m.rating,
          reviews: m.reviews,
        }));
        console.log(`[MATCH] Found ${results.productMatches.length} product matches`);
      }
    } catch (e) {
      console.warn('[MATCH] products search failed:', e.message);
    }

    // Step 4: Visual matches as fallback
    if (!results.exactMatches?.length && !results.productMatches?.length) {
      try {
        const visualData = await googleLensSearch(imageUrl, 'visual_matches');
        if (visualData.visual_matches?.length > 0) {
          results.visualMatches = visualData.visual_matches.slice(0, 6).map(m => ({
            matchType: 'visual',
            title: m.title,
            source: m.source,
            link: m.link,
            thumbnail: m.thumbnail,
          }));
          console.log(`[MATCH] Found ${results.visualMatches.length} visual matches`);
        }
      } catch (e) {
        console.warn('[MATCH] visual_matches failed:', e.message);
      }
    }

    // Cleanup Imgur (async, don't await)
    deleteFromImgur(imgurData.deleteHash);

    res.json({ success: true, ...results });

  } catch (err) {
    console.error('[MATCH ERROR]', err.message);
    res.status(500).json({ error: err.message });
  }
}
