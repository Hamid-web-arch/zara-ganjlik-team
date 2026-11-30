// Single place that actually talks to Resend — both the password-reset email (auth.js)
// and the "new moment needs approval" notification (router.js) go through this, instead
// of each re-implementing the same API-key check and send call.
export async function sendEmail({ to, subject, html }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error(`RESEND_API_KEY təyin olunmayıb, e-poçt göndərilmədi (mövzu: ${subject}).`);
    return;
  }
  const { Resend } = await import("resend");
  const resend = new Resend(apiKey);
  // The SDK resolves with { data, error } instead of throwing on an API-side rejection
  // (bad key, unverified sender domain, etc.) — left unchecked, that failure was
  // completely silent: the request "succeeded" from our code's point of view while no
  // email ever went out.
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM || "Zara GNC <onboarding@resend.dev>",
    to,
    subject,
    html,
  });
  if (error) console.error(`Resend e-poçtu göndərilmədi (mövzu: ${subject}):`, error);
}
