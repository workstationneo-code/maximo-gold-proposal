# MAXIMO GOLD proposal

Vite + React proposal experience with bilingual Arabic/English presentation and a server-side package selection handler.

## Package selection

The package selection form posts to `/api/package-selection`. The handler validates the submission and sends the existing Brevo email notification. When Clientflow forwarding is configured, it also sends a server-to-server copy to the shared Clientflow enquiry inbox.

## Production environment

Configure these in the Vercel **Production** environment:

- `BREVO_API_KEY`
- `NOTIFICATION_EMAIL`
- `BREVO_SENDER_EMAIL`
- `CLIENTFLOW_WEBHOOK_SECRET`: same random secret as Clientflow's `ENQUIRY_WEBHOOK_SECRET`.
- `CLIENTFLOW_WEBHOOK_URL`: optional; defaults to the Clientflow production endpoint.

See `.env.example`. Keep all values server-only; never expose them in Vite client variables or commit actual values.

After configuration, redeploy Production and submit a test package selection. Confirm it appears in Clientflow before marking the connection live.
