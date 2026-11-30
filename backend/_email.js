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
  await resend.emails.send({
    from: process.env.EMAIL_FROM || "Zara GNC <onboarding@resend.dev>",
    to,
    subject,
    html,
  });
}
