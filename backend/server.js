import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import { scanRoom } from './routes/scan.js';
import { matchImage } from './routes/imagematch.js';
import { findNearbyStores } from './routes/nearby.js';
import { searchPrices } from './routes/prices.js';
import { fullPipeline } from './routes/pipeline.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  methods: ['GET', 'POST'],
}));
app.use(express.json({ limit: '20mb' }));

// Multer: memory storage for image uploads (up to 15MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files allowed'));
  }
});

// ─── Routes ──────────────────────────────────────────────────────────────────

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    apis: {
      anthropic: !!process.env.ANTHROPIC_API_KEY,
      serpapi: !!process.env.SERPAPI_KEY,
      google_places: !!process.env.GOOGLE_PLACES_KEY,
      imgur: !!process.env.IMGUR_CLIENT_ID,
    }
  });
});

// 1. Scan room image → identify furniture items with bounding boxes
//    POST /api/scan  body: multipart image file
app.post('/api/scan', upload.single('image'), scanRoom);

// 2. Match a single furniture crop via Google Lens (exact image match)
//    POST /api/match  body: { imageBase64, itemName, itemDescription }
app.post('/api/match', matchImage);

// 3. Find nearby physical stores by GPS
//    POST /api/nearby  body: { lat, lng, query }
app.post('/api/nearby', findNearbyStores);

// 4. Search prices across Google Shopping + Daraz
//    POST /api/prices  body: { productName, location }
app.post('/api/prices', searchPrices);

// 5. FULL PIPELINE: scan + match + nearby + prices for all items
//    POST /api/pipeline  body: multipart { image, lat, lng }
app.post('/api/pipeline', upload.single('image'), fullPipeline);

// Error handler
app.use((err, req, res, next) => {
  console.error('[ERROR]', err.message);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`\n🏠 FurnishAI Backend running on http://localhost:${PORT}`);
  console.log(`   API Keys loaded: ${[
    process.env.ANTHROPIC_API_KEY && 'Anthropic ✓',
    process.env.SERPAPI_KEY && 'SerpApi ✓',
    process.env.GOOGLE_PLACES_KEY && 'Google Places ✓',
    process.env.IMGUR_CLIENT_ID && 'Imgur ✓',
  ].filter(Boolean).join('  ')}\n`);
});
