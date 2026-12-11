export async function onRequestPost(context) {
  try {
    const body = await context.request.json().catch(() => ({}));
    const { apiKey, from, reply_to, to, subject, html, text } = body || {};

    const key =
      apiKey ||
      context.env?.RESEND_API_KEY ||
      context.env?.VITE_RESEND_API_KEY ||
      "";

    if (!key) {
      return new Response(
        JSON.stringify({ ok: false, error: "Falta la API Key de Resend en el servidor" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const resendPayload = {
      from: from || "Alex de Aval Community <contacto@avalcommunity.com>",
      reply_to: reply_to || "contacto@avalcommunity.com",
      to: Array.isArray(to) ? to : [to],
      subject: subject || "Confirmación de Orden - Aval Community CR",
      html: html || "<p>Confirmación Aval Community</p>",
    };
    if (text) resendPayload.text = text;

    const resendResp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(resendPayload),
    });

    const resendData = await resendResp.json().catch(() => ({}));
    return new Response(JSON.stringify(resendData), {
      status: resendResp.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(
      JSON.stringify({ ok: false, error: e?.message || "Error al enviar correo" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
}
