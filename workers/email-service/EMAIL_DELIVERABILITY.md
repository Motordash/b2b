# Postmark delivery for 4Tparts B2B

The email worker sends account messages from noreply@4tparts.com through the outbound transactional stream. Customer replies go to support@4tparts.com.

1. In Postmark, open Sender Signatures and check that 4tparts.com is verified or that the individual sender noreply@4tparts.com is confirmed. Use the DNS records shown by Postmark if domain verification is pending.
2. Open the intended Postmark server, select API Tokens and copy its Server API Token.
3. In Cloudflare, open Workers & Pages → b2b-email-service → Settings → Variables and Secrets. Add POSTMARK_SERVER_TOKEN as a Secret and deploy the settings. Use a separate sandbox server token for b2b-email-service-dev.
4. Deploy the updated email worker after configuring the secret. For the first authorized test, check the message in the Postmark server's Activity and confirm receipt in the intended mailbox.

[Postmark email API](https://postmarkapp.com/developer/api/email-api) · [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
