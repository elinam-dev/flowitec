import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';
import { getSubmissions } from '@/lib/db';
import { isRateLimited } from '@/lib/formGuard';

const sha256 = (value) => createHash('sha256').update(value).digest();

// Simple auth check - you can enhance this with proper authentication
function isAuthorized(request) {
  const authHeader = request.headers.get('authorization') || '';
  const token = process.env.ADMIN_API_TOKEN;

  // Submissions contain personal data, so deny access when no token is configured
  if (!token) {
    console.warn('⚠️ ADMIN_API_TOKEN not set - admin API is locked');
    return false;
  }

  // Constant-time comparison so response timing doesn't leak the token
  return timingSafeEqual(sha256(authHeader), sha256(`Bearer ${token}`));
}

export async function GET(request) {
  // Check authorization; slow down token guessing
  if (!isAuthorized(request)) {
    if (isRateLimited(request, 'admin')) {
      return NextResponse.json({ error: 'Too many attempts' }, { status: 429 });
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'contact';
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit'), 10) || 100, 1), 500);
    const offset = Math.max(parseInt(searchParams.get('offset'), 10) || 0, 0);

    const submissions = await getSubmissions(type, limit, offset);

    return NextResponse.json({
      success: true,
      data: submissions,
      count: submissions.length
    });
  } catch (error) {
    console.error('API error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch submissions' },
      { status: 500 }
    );
  }
}
