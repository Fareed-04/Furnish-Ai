import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SCAN_SYSTEM_PROMPT = `You are an expert interior designer and furniture identification AI.
Analyze room images and identify ALL visible furniture and interior items.

For each item:
- Provide accurate bounding boxes as PERCENTAGES of image width/height (0-100 scale)
- Be precise with bbox — the coordinates will be used to CROP the exact item for image reverse search
- Identify the item type, likely material, color, style as specifically as possible
- Assign a search_query that would find this EXACT item on Google Images

RESPOND ONLY WITH VALID JSON — no markdown fences, no explanation text.

JSON format:
{
  "room_type": "living room",
  "items": [
    {
      "id": 1,
      "name": "Human-readable item name",
      "category": "Seating|Tables|Lighting|Storage|Bedroom|Decor|Rugs|Other",
      "style": "mid-century modern|contemporary|industrial|...",
      "material": "fabric|wood|metal|glass|...",
      "color": "primary color description",
      "description": "Detailed 1-sentence visual description for image search",
      "search_query": "exact Google search query to find this item e.g. 'grey mid-century 3-seater sofa wooden tapered legs'",
      "bbox": { "x": 10, "y": 20, "w": 30, "h": 25 }
    }
  ]
}

Identify between 3 and 8 items. Focus on FURNITURE and significant decor — not walls, floors, or windows.`;

export async function scanRoom(req, res) {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image uploaded' });

    const base64 = req.file.buffer.toString('base64');
    const mediaType = req.file.mimetype || 'image/jpeg';

    console.log(`[SCAN] Processing ${req.file.originalname} (${(req.file.size / 1024).toFixed(0)}KB)`);

    const response = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 3000,
      system: SCAN_SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
          { type: 'text', text: 'Identify all furniture and interior items in this room. Return precise bounding box coordinates for each item — these will be used to crop the exact item for reverse image search.' }
        ]
      }]
    });

    const text = response.content.map(b => b.text || '').join('');
    const clean = text.replace(/```json|```/g, '').trim();
    const result = JSON.parse(clean);

    console.log(`[SCAN] Found ${result.items?.length} items in ${result.room_type}`);
    res.json({ success: true, ...result });

  } catch (err) {
    console.error('[SCAN ERROR]', err.message);
    res.status(500).json({ error: err.message });
  }
}
