// Client-side form submit that copes with non-JSON error responses
// (e.g. the host's own "payload too large" page) and timeouts

const TIMEOUT_MS = 45000;

export async function submitForm(url, body) {
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: isFormData ? undefined : { 'Content-Type': 'application/json' },
      body: isFormData ? body : JSON.stringify(body),
      signal: controller.signal,
    });

    let data = {};
    try {
      data = await response.json();
    } catch {
      // Not JSON — fall through to a status-based message
    }

    if (response.ok) return { ok: true, message: data.message };

    if (response.status === 413) {
      return { ok: false, error: 'Your file is too large. Please upload a file under 4MB.' };
    }
    return {
      ok: false,
      error: data.error || 'Something went wrong. Please try again, or email info@flowitec.com.',
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err.name === 'AbortError'
          ? 'The request took too long. Please check your connection and try again.'
          : 'Network error. Please check your connection and try again.',
    };
  } finally {
    clearTimeout(timer);
  }
}
