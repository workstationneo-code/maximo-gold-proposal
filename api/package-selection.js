import { randomUUID } from "node:crypto";

const OWNER_EMAIL = process.env.NOTIFICATION_EMAIL || "work.station.neo@gmail.com";
const SENDER_EMAIL = process.env.BREVO_SENDER_EMAIL || "work.station.neo@gmail.com";

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "Email notifications are not configured yet." });
  }

  const { name, email, phone, developmentPackage, developmentPrice, carePlan, carePrice, careBilling, carePreviousPrice, careFeatures, language } = req.body || {};
  if (![name, email, phone, developmentPackage, carePlan].every((value) => typeof value === "string" && value.trim())) {
    return res.status(400).json({ error: "Please complete all required fields and choose both packages." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "A valid client email is required." });
  }

  const enquiryId = randomUUID();
  const safeName = escapeHtml(name.trim());
  const safeEmail = escapeHtml(email.trim());
  const safePhone = escapeHtml(phone.trim());
  const safeDevelopment = escapeHtml(developmentPackage.trim());
  const safeCare = escapeHtml(carePlan.trim());
  const careAmount = Number(carePrice);
  const safeCarePrice = Number.isFinite(careAmount) ? careAmount.toLocaleString("en-US") + " EGP" : "As quoted";
  const safeCareBilling = escapeHtml(careBilling || "As agreed");
  const previousCareAmount = Number(carePreviousPrice);
  const safePreviousCarePrice = Number.isFinite(previousCareAmount) && previousCareAmount > 0 ? previousCareAmount.toLocaleString("en-US") + " EGP" : "";
  const price = Number(developmentPrice);
  const safePrice = Number.isFinite(price) ? price.toLocaleString("en-US") + " EGP" : "As quoted";
  const features = Array.isArray(careFeatures)
    ? careFeatures.slice(0, 12).map((feature) => "<li>" + escapeHtml(feature) + "</li>").join("")
    : "";

  const htmlContent = `
    <div style="font-family:Arial,sans-serif;color:#211e19;max-width:640px;margin:auto;padding:28px;background:#f4efe6">
      <div style="background:#171613;color:#f4ecdf;padding:28px;border-bottom:3px solid #c6a45e">
        <div style="font-size:12px;letter-spacing:3px;color:#d8bd7c">VELTRIX × MAXIMO GOLD</div>
        <h1 style="font-size:25px;font-weight:500;margin:16px 0 0">New proposal package selection</h1>
      </div>
      <div style="padding:26px;background:#fffdf8">
        <p>A client has submitted their selected packages from the MAXIMO GOLD proposal.</p>
        <h2 style="font-size:16px;color:#98783d">Client details</h2>
        <p><b>Name:</b> ${safeName}<br><b>Email:</b> ${safeEmail}<br><b>Phone:</b> ${safePhone}</p>
        <h2 style="font-size:16px;color:#98783d">Selected packages</h2>
        <p><b>Website package:</b> ${safeDevelopment}<br><b>Development fee:</b> ${safePrice}<br><b>Mandatory care plan:</b> ${safeCare}<br><b>Care plan fee:</b> ${safeCarePrice} / ${safeCareBilling}${safePreviousCarePrice ? "<br><b>Previous care price:</b> " + safePreviousCarePrice : ""}</p>
        <h3 style="font-size:14px">Care plan scope</h3>
        <ul>${features}</ul>
        <p style="font-size:12px;color:#786f61">Language selected on proposal: ${escapeHtml(language || "unknown")}</p>
      </div>
      <div style="padding:16px;text-align:center;font-size:11px;color:#867b68">Automated notification from the MAXIMO GOLD proposal website.</div>
    </div>`;

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "accept": "application/json",
        "api-key": apiKey,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        sender: { name: "VELTRIX", email: SENDER_EMAIL },
        to: [{ email: OWNER_EMAIL, name: "VELTRIX" }],
        replyTo: { email: email.trim(), name: name.trim() },
        subject: "MAXIMO GOLD — New package selection from " + name.trim(),
        htmlContent
      })
    });

    if (!response.ok) {
      const details = await response.text();
      console.error("Brevo send failed:", response.status, details);
      return res.status(502).json({ error: "The notification email could not be sent." });
    }

    let clientflowSynced = false;
    const webhookSecret = process.env.CLIENTFLOW_WEBHOOK_SECRET;
    if (webhookSecret) {
      try {
        const syncResponse = await fetch(process.env.CLIENTFLOW_WEBHOOK_URL || "https://clientflow-crm-workstationneo-5718.vercel.app/api/enquiries", {
          method: "POST",
          headers: { "content-type": "application/json", "x-clientflow-webhook-secret": webhookSecret },
          body: JSON.stringify({
            source_name: "Maximo Gold",
            source_external_id: enquiryId,
            contact_name: name.trim(),
            email: email.trim(),
            phone: phone.trim(),
            company_name: "MAXIMO GOLD",
            message: [
              "Website package: " + developmentPackage + " (EGP " + developmentPrice + ")",
              "Care plan: " + carePlan + " (EGP " + carePrice + " / " + (careBilling || "as agreed") + ")",
              "Language: " + (language || "unknown")
            ].join("\n")
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(8000)
        });
        clientflowSynced = syncResponse.ok;
        if (!syncResponse.ok) console.error("Maximo Gold Clientflow sync failed:", syncResponse.status, await syncResponse.text());
      } catch (syncError) {
        console.error("Maximo Gold Clientflow sync request failed:", syncError);
      }
    } else {
      console.warn("Maximo Gold Clientflow sync is not configured: CLIENTFLOW_WEBHOOK_SECRET is missing.");
    }

    return res.status(200).json({ success: true, clientflowSynced });
  } catch (error) {
    console.error("Package notification error:", error);
    return res.status(500).json({ error: "Unable to send package notification." });
  }
}
