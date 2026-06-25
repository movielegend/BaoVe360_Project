const sharp = require('sharp');

const ALLOWED_TYPES = new Set([
  'REAL_PERSON',
  'SCREEN_PHOTO',
  'PRINTED_PHOTO',
  'AI_GENERATED',
  'UNKNOWN',
]);

function rejectedResult(type, reason, confidence = 0) {
  return {
    isRealPerson: false,
    type: ALLOWED_TYPES.has(type) ? type : 'UNKNOWN',
    confidence,
    reason,
  };
}

function parseGeminiResult(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return rejectedResult('UNKNOWN', 'GEMINI_INVALID_JSON');
  }

  const confidence = Number(parsed?.confidence);
  if (
    typeof parsed?.isRealPerson !== 'boolean' ||
    !ALLOWED_TYPES.has(parsed?.type) ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 100 ||
    typeof parsed?.reason !== 'string' ||
    !parsed.reason.trim()
  ) {
    return rejectedResult('UNKNOWN', 'GEMINI_INVALID_SCHEMA');
  }

  const isStrictlyReal = parsed.isRealPerson === true && parsed.type === 'REAL_PERSON';
  return {
    isRealPerson: isStrictlyReal,
    type: parsed.type,
    confidence,
    reason: parsed.reason.trim().slice(0, 1000),
  };
}

async function analyzeAntiSpoof(imageBuffer) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { ...rejectedResult('UNKNOWN', 'GEMINI_API_KEY_NOT_CONFIGURED'), isTransient: true };

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const timeoutMs = Number(process.env.GEMINI_TIMEOUT_MS || 15000);
  const normalized = await sharp(imageBuffer)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 92 })
    .toBuffer();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              {
                text: [
                  'You are an enterprise attendance anti-spoofing classifier.',
                  'Inspect the selfie for screen pixels, moire, glare, bezels, reflections, paper texture, print dots,',
                  'flat lighting, repeated/generated facial artifacts, unnatural eyes/teeth/skin, and missing real-world depth cues.',
                  'Classify exactly one type: REAL_PERSON, SCREEN_PHOTO, PRINTED_PHOTO, AI_GENERATED, UNKNOWN.',
                  'Use REAL_PERSON only when this is clearly a live human photographed directly by the camera.',
                  'When uncertain, return UNKNOWN and isRealPerson=false. Never infer identity.',
                ].join(' '),
              },
              {
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: normalized.toString('base64'),
                },
              },
            ],
          }],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
            responseJsonSchema: {
              type: 'object',
              additionalProperties: false,
              required: ['isRealPerson', 'type', 'confidence', 'reason'],
              properties: {
                isRealPerson: { type: 'boolean' },
                type: {
                  type: 'string',
                  enum: ['REAL_PERSON', 'SCREEN_PHOTO', 'PRINTED_PHOTO', 'AI_GENERATED', 'UNKNOWN'],
                },
                confidence: { type: 'number', minimum: 0, maximum: 100 },
                reason: { type: 'string' },
              },
            },
          },
        }),
      }
    );

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      const isTransient = [429, 502, 503, 504].includes(response.status);
      return { ...rejectedResult('UNKNOWN', `GEMINI_HTTP_${response.status}: ${detail}`), isTransient };
    }

    const payload = await response.json();
    const text = payload?.candidates?.[0]?.content?.parts
      ?.map((part) => part?.text || '')
      .join('')
      .trim();
    if (!text) return rejectedResult('UNKNOWN', 'GEMINI_EMPTY_RESPONSE');
    return parseGeminiResult(text);
  } catch (error) {
    return {
      ...rejectedResult('UNKNOWN', error?.name === 'AbortError' ? 'GEMINI_TIMEOUT' : `GEMINI_ERROR: ${error.message}`),
      isTransient: true,
    };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  ALLOWED_TYPES,
  parseGeminiResult,
  analyzeAntiSpoof,
};
