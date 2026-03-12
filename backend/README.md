# 🏠 FurnishAI — Full Stack Setup Guide

Scan any room photo → AI identifies every furniture item → finds exact matches via Google Lens →
shows GPS-nearest stores → prices from Google Shopping + Daraz.

---

## Architecture

```
Browser (React)
    │
    │  POST /api/pipeline  (image + GPS coords)
    ▼
Express Backend (Node.js)
    │
    ├── Claude Vision API  → identify items + bounding boxes
    │
    ├── For each item:
    │   ├── Sharp          → crop exact item from image
    │   ├── Imgur API      → host crop publicly (needed for Lens URL)
    │   ├── SerpApi Lens   → exact_matches (image-based, not text)
    │   ├── SerpApi Shopping → prices (Pakistan + global)
    │   ├── Google Places  → nearby stores by GPS (10km radius)
    │   └── Claude AI      → synthesize branded/local/best options
    │
    └── Return full results to frontend
```

---

## Step 1 — Get API Keys (15 minutes total)

### 1. Anthropic (Claude Vision)
- Go to: https://console.anthropic.com
- Create API key
- Cost: ~$0.01 per room scan

### 2. SerpApi (Google Lens + Shopping)
- Go to: https://serpapi.com
- Sign up → copy API key from dashboard
- Free tier: 100 searches/month
- Paid: $50/month for 5,000 searches (~$0.01/search)
- Each scan uses: ~3 Lens calls + 2 Shopping calls = 5 calls = $0.05/scan

### 3. Google Places API
- Go to: https://console.cloud.google.com
- Create project → Enable "Places API (New)"
- Create API key → restrict to "Places API"
- Cost: $0.017 per Nearby Search request
- Free: $200/month credit = ~11,700 free requests

### 4. Imgur (free image hosting for Lens)
- Go to: https://api.imgur.com/oauth2/addclient
- Register as "Anonymous usage (public access)" application
- Copy Client ID
- Free: 12,500 uploads/month, images auto-delete after 6 months
- Note: Images are public — only crop thumbnails are uploaded, not full room photos

### 5. Daraz Affiliate API (optional — Pakistan-specific prices)
- Go to: https://affiliate.daraz.pk
- Register as affiliate → Get App Key + Secret
- Free to use

---

## Step 2 — Backend Setup

```bash
cd furnish-ai/backend

# Install dependencies
npm install

# Set up environment variables
cp .env.example .env
# Edit .env and fill in your API keys

# Start the server
npm run dev
# Server runs on http://localhost:3001

# Verify all APIs are connected
curl http://localhost:3001/health
# Should show: {"status":"ok","apis":{"anthropic":true,"serpapi":true,...}}
```

---

## Step 3 — Frontend Setup

### Option A: Use in existing React project (Vite/CRA)
```bash
# Copy App.jsx to your project
# Install no extra dependencies needed
# Make sure API_BASE in App.jsx matches your backend URL
```

### Option B: New Vite project from scratch
```bash
npm create vite@latest furnish-frontend -- --template react
cd furnish-frontend
npm install
# Replace src/App.jsx with the provided App.jsx
npm run dev
# Frontend runs on http://localhost:5173
```

### Option C: Deploy to Vercel/Netlify
```bash
# Update API_BASE in App.jsx to your deployed backend URL
# Deploy frontend normally
```

---

## Step 4 — Backend Deployment (Production)

### Railway (recommended — easiest)
```bash
npm install -g railway
railway login
railway init
railway add
railway up
# Set environment variables in Railway dashboard
```

### Render
- Connect GitHub repo
- Set build command: `npm install`
- Set start command: `npm start`
- Add all env variables in Render dashboard

### DigitalOcean App Platform
- Similar to Render, connects to GitHub

---

## API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `GET /health` | GET | Check all API keys loaded |
| `POST /api/pipeline` | POST | Full pipeline: scan + match + nearby + prices |
| `POST /api/scan` | POST | Claude Vision room scan only |
| `POST /api/match` | POST | Google Lens image match only |
| `POST /api/nearby` | POST | Google Places nearby stores only |
| `POST /api/prices` | POST | Google Shopping + Daraz prices only |

### /api/pipeline request
```
Content-Type: multipart/form-data
Fields:
  image  (file)   - room photo
  lat    (string) - user GPS latitude (optional but recommended)
  lng    (string) - user GPS longitude
```

### /api/pipeline response
```json
{
  "success": true,
  "room_type": "living room",
  "processingTimeSeconds": 18.4,
  "userLocation": { "lat": 31.5204, "lng": 74.3587 },
  "items": [
    {
      "id": 1,
      "name": "Mid-Century Sofa",
      "category": "Seating",
      "bbox": { "x": 10, "y": 35, "w": 38, "h": 28 },
      "cropBase64": "data:image/jpeg;base64,...",
      "lensMatches": {
        "exact": [ { "title": "...", "link": "...", "price": {...} } ],
        "products": [ ... ]
      },
      "nearbyStores": [
        { "name": "Habitt", "address": "Packages Mall, Lahore", "rating": 4.2, "distanceKm": 2.1, "mapsUrl": "..." }
      ],
      "options": {
        "branded": { "name": "...", "price": "...", "link": "...", "address": "...", "match_confidence": "exact" },
        "local":   { "name": "...", "price": "Rs ...", "distance_km": 2.1, "address": "Actual GPS-verified address" },
        "best":    { "name": "...", "price": "...", "link": "..." }
      },
      "errors": []
    }
  ]
}
```

---

## Cost Estimate (Per Room Scan)

| Service | Calls | Unit Cost | Cost/Scan |
|---|---|---|---|
| Anthropic (scan + synthesize) | 2 | $0.005 | $0.01 |
| SerpApi Lens (exact + products) | 2 per item × 5 items | $0.005 | $0.05 |
| SerpApi Shopping (PK + global) | 2 per item × 5 items | $0.005 | $0.05 |
| Google Places | 2 per item × 5 items | $0.017 | $0.17 |
| Imgur | 5 uploads | Free | $0.00 |
| **TOTAL** | | | **~$0.28/scan** |

At $5/scan to users → 94% margin. At $1/scan → 72% margin.

---

## Troubleshooting

**"Imgur upload failed"**
→ Check IMGUR_CLIENT_ID in .env. Make sure you registered for "Anonymous usage".

**"Google Lens returned 0 results"**
→ The cropped image may be too small. Bounding boxes < 10% of image area often fail.
→ Sharp crop is adding 5% padding which helps. Consider increasing to 10%.

**"Google Places returned 0 stores"**
→ Check GOOGLE_PLACES_KEY. Make sure "Places API (New)" is enabled (not legacy Places API).
→ Increase radius from 10000 to 20000 in nearby.js for smaller cities.

**"Synthesis failed: JSON parse error"**
→ Claude sometimes returns malformed JSON. Add retry logic or catch and return raw lens results.

**GPS not working on mobile**
→ Requires HTTPS in production. Use Railway/Render with auto-SSL.
→ During development, localhost is exempt from HTTPS requirement.
