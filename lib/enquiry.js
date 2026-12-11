import { NextResponse } from 'next/server';
import { sendEmail, getContactEmailTemplate } from '@/lib/email';
import { saveSubmission } from '@/lib/db';
import {
  cleanFields,
  isValidEmail,
  isBot,
  isRateLimited,
  HONEYPOT_FIELD,
  FALLBACK_CONTACT_MESSAGE,
} from '@/lib/formGuard';

const SUBJECTS = {
  quote: 'New Quote Request',
  contact: 'New Contact Form Submission',
};

// Shared handler for the quote and contact enquiry forms
export async function handleEnquiry(request, type) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  // Pretend success so bots don't learn they were caught
  if (isBot(body[HONEYPOT_FIELD])) {
    return NextResponse.json({ success: true, message: 'Thank you. We will contact you soon.' });
  }

  if (isRateLimited(request, type)) {
    return NextResponse.json(
      { error: 'Too many submissions. Please wait a few minutes, or email info@flowitec.com.' },
      { status: 429 }
    );
  }

  const { name, email, phone, company, country, interest, message } = body;
  const { data, error } = cleanFields({ name, email, phone, company, country, interest, message });
  if (error) return NextResponse.json({ error }, { status: 400 });

  if (!data.name || !data.email || !data.message) {
    return NextResponse.json({ error: 'Name, email, and message are required.' }, { status: 400 });
  }
  if (!isValidEmail(data.email)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }
  if (body.consent !== true) {
    return NextResponse.json({ error: 'Please accept the Privacy Policy to continue.' }, { status: 400 });
  }

  const submission = { consentAt: new Date().toISOString(), ...data };

  const saved = await saveSubmission(type, submission);
  const emailResult = await sendEmail({
    to: 'info@flowitec.com',
    subject: `${SUBJECTS[type]} from ${data.name.replace(/[\r\n]+/g, ' ')}`,
    html: getContactEmailTemplate(submission),
    formType: type,
  });

  // Only tell the visitor it worked if the enquiry reached us somewhere
  const stored = saved?.id && !String(saved.id).startsWith('mock-');
  if (!emailResult.success && !stored) {
    console.error(`${type} enquiry lost: email and database both failed`);
    return NextResponse.json({ error: FALLBACK_CONTACT_MESSAGE }, { status: 502 });
  }

  return NextResponse.json({
    success: true,
    message: 'Thank you. We will contact you soon.',
  });
}
