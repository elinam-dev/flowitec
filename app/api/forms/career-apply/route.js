import { NextResponse } from 'next/server';
import { sendEmail, escapeHtml } from '@/lib/email';
import { saveSubmission } from '@/lib/db';
import { JOBS } from '@/lib/mockData';
import {
  cleanFields,
  isValidEmail,
  isBot,
  isRateLimited,
  HONEYPOT_FIELD,
} from '@/lib/formGuard';

// Vercel rejects request bodies over 4.5MB before this code runs, so keep CVs under that
const MAX_CV_BYTES = 4 * 1024 * 1024;

// Check the file's actual contents, not just its name
const CV_SIGNATURES = {
  pdf: [[0x25, 0x50, 0x44, 0x46]], // %PDF
  doc: [[0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]], // legacy Word (OLE)
  docx: [[0x50, 0x4b, 0x03, 0x04]], // zip container
};

function matchesSignature(buffer, ext) {
  return (CV_SIGNATURES[ext] || []).some((sig) => sig.every((byte, i) => buffer[i] === byte));
}

const FALLBACK_MESSAGE =
  'We could not submit your application right now. Please email your CV to info@flowitec.com.';

export async function POST(request) {
  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  // Pretend success so bots don't learn they were caught
  if (isBot(formData.get(HONEYPOT_FIELD))) {
    return NextResponse.json({ success: true, message: 'Application submitted successfully!' });
  }

  if (isRateLimited(request, 'career')) {
    return NextResponse.json(
      { error: 'Too many submissions. Please wait a few minutes and try again.' },
      { status: 429 }
    );
  }

  const field = (key) => {
    const value = formData.get(key);
    return typeof value === 'string' ? value : undefined;
  };

  const { data, error } = cleanFields({
    name: field('name'),
    email: field('email'),
    phone: field('phone'),
    position: field('position'),
    coverLetter: field('coverLetter'),
  });
  if (error) return NextResponse.json({ error }, { status: 400 });

  const { name, email, phone, position, coverLetter } = data;

  if (!name || !email || !position) {
    return NextResponse.json({ error: 'Name, email, and position are required.' }, { status: 400 });
  }
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }
  if (field('consent') !== 'true') {
    return NextResponse.json({ error: 'Please accept the Privacy Policy to continue.' }, { status: 400 });
  }

  // The vacancy may have closed while the applicant had the page open
  if (!JOBS.some((job) => job.isActive && job.title === position)) {
    return NextResponse.json({ error: 'This position is no longer open.' }, { status: 410 });
  }

  const cv = formData.get('cv');
  const hasCv = cv && typeof cv === 'object' && typeof cv.arrayBuffer === 'function' && cv.size > 0;
  if (!hasCv) {
    return NextResponse.json({ error: 'Please attach your CV.' }, { status: 400 });
  }

  const ext = (cv.name || '').split('.').pop().toLowerCase();
  if (!CV_SIGNATURES[ext]) {
    return NextResponse.json({ error: 'CV must be a PDF or Word document.' }, { status: 400 });
  }
  if (cv.size > MAX_CV_BYTES) {
    return NextResponse.json({ error: 'CV must be 4MB or smaller.' }, { status: 400 });
  }

  const cvBuffer = Buffer.from(await cv.arrayBuffer());
  if (!matchesSignature(cvBuffer, ext)) {
    return NextResponse.json(
      { error: 'That file does not look like a valid PDF or Word document.' },
      { status: 400 }
    );
  }

  const baseName = cv.name.replace(/[^\w.-]/g, '_').slice(-100);
  const cvFileName = `${Date.now()}-${baseName}`;
  const submission = { consentAt: new Date().toISOString(), name, email, phone, position, coverLetter };

  const saved = await saveSubmission('career', submission, [
    { filename: cvFileName, content: cvBuffer.toString('base64'), encoding: 'base64' },
  ]);

  const emailTemplate = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #0D47A1; color: white; padding: 20px; text-align: center; }
        .content { padding: 20px; background: #f9f9f9; }
        .field { margin-bottom: 15px; }
        .label { font-weight: bold; color: #0D47A1; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h2>New Job Application</h2>
        </div>
        <div class="content">
          <div class="field"><span class="label">Name:</span> ${escapeHtml(name)}</div>
          <div class="field"><span class="label">Email:</span> ${escapeHtml(email)}</div>
          <div class="field"><span class="label">Phone:</span> ${phone ? escapeHtml(phone) : 'N/A'}</div>
          <div class="field"><span class="label">Position:</span> ${escapeHtml(position)}</div>
          <div class="field">
            <span class="label">Cover Letter:</span>
            <p>${coverLetter ? escapeHtml(coverLetter).replace(/\n/g, '<br>') : 'N/A'}</p>
          </div>
          <div class="field"><span class="label">CV Attached:</span> ${escapeHtml(cvFileName)}</div>
          <div class="field"><span class="label">Privacy consent:</span> Given ${submission.consentAt}</div>
        </div>
      </div>
    </body>
    </html>
  `;

  const emailResult = await sendEmail({
    to: 'info@flowitec.com',
    subject: `New Job Application from ${name.replace(/[\r\n]+/g, ' ')} - ${position}`,
    html: emailTemplate,
    attachments: [{ filename: cvFileName, content: cvBuffer }],
    formType: 'career',
  });

  // Only tell the applicant it worked if the application reached us somewhere
  const stored = saved?.id && !String(saved.id).startsWith('mock-');
  if (!emailResult.success && !stored) {
    console.error('Career application lost: email and database both failed');
    return NextResponse.json({ error: FALLBACK_MESSAGE }, { status: 502 });
  }

  return NextResponse.json({
    success: true,
    message: 'Application submitted successfully! We will review your application and contact you soon.',
  });
}
