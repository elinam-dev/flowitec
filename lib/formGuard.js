// Shared protections for the public form endpoints

export const LIMITS = {
  name: 200,
  email: 254,
  phone: 40,
  company: 200,
  country: 100,
  interest: 100,
  position: 200,
  message: 5000,
  coverLetter: 10000,
};

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

export function isValidEmail(value) {
  return typeof value === 'string' && value.length <= LIMITS.email && EMAIL_RE.test(value);
}

// Trims strings and returns the first field that is too long, if any
export function cleanFields(data) {
  const cleaned = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined) continue;
    if (typeof value !== 'string') {
      cleaned[key] = value;
      continue;
    }
    const trimmed = value.trim();
    if (LIMITS[key] && trimmed.length > LIMITS[key]) {
      return { error: `${key} is too long (max ${LIMITS[key]} characters).` };
    }
    cleaned[key] = trimmed;
  }
  return { data: cleaned };
}

// Hidden field real visitors never see; bots that fill every input reveal themselves
export const HONEYPOT_FIELD = 'website';

export function isBot(value) {
  return typeof value === 'string' && value.trim() !== '';
}

// Best-effort per-IP rate limit. Serverless instances don't share memory, so this
// slows down floods from one source rather than enforcing an exact global limit.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map();

export function isRateLimited(request, bucket) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);

  if (hits.size > 5000) {
    for (const [k, times] of hits) {
      if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
    }
  }
  return recent.length > MAX_PER_WINDOW;
}

export const FALLBACK_CONTACT_MESSAGE =
  'We could not send your message right now. Please email us directly at info@flowitec.com.';
