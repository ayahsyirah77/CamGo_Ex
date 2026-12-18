import type { VercelRequest, VercelResponse } from '@vercel/node';
import spatialIntentHandler from './_extract-spatial-intent.js';
import generateItineraryHandler from './_generate-itinerary.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const action = Array.isArray(req.query.action) ? req.query.action[0] : req.query.action;
  if (action === 'extract-spatial-intent') {
    return spatialIntentHandler(req, res);
  }
  if (action === 'generate-itinerary') {
    return generateItineraryHandler(req, res);
  }
  return res.status(404).json({ error: `Unknown AI action: ${action || 'none'}` });
}