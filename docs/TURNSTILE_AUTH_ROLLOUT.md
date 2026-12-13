# Turnstile authentication rollout (existing widget)

This integration uses Supabase Auth's native Turnstile provider, not a new
verification endpoint. The existing browser-to-Supabase sign-up/sign-in flow
is preserved. Supabase owns the server-side Siteverify request; do not redeem a
token separately before submitting it to Supabase. Tokens are single-use.

## Deployment contract

- Public site key: `0x4AAAAAAGo25c1CerxP0xGV`. Confirm the existing widget's
  allowed hostnames and mode in Cloudflare; do not create or rotate a widget.
- Backend secret destination: the matching Supabase project's Auth > Bot and
  Abuse Protection > CAPTCHA provider (Turnstile), **not** a Vite variable,
  Render frontend variable, source file or issue. The maintainer transfers
  the secret directly from the Cloudflare dashboard into Supabase.
- Frontend build: set `VITE_TURNSTILE_ENABLED=true`. The supplied public key is
  the default; optional `VITE_TURNSTILE_SITE_KEY` overrides it for a test or
  staging widget. Without the enable flag, existing auth remains unchanged.
- Only email/password login and registration render a widget; OAuth remains
  on the existing path. Use the `login` and `signup` actions for analytics.
  Supabase's hosted verification interface does not expose a custom
  action/hostname comparison hook here; restrict the widget's hostnames at
  Cloudflare and use a separate staging key/secret pair if available.
- If a Content-Security-Policy is configured at the edge, allow
  `https://challenges.cloudflare.com` for script-src and frame-src per the
  Cloudflare CSP reference. Do not weaken other directives.
- Invisible mode requires a privacy addendum link, which is present in both
  the interactive and crawlable privacy policy.

## Acceptance (pending actual deployment)

1. Build and typecheck the exact commit. In staging, enable the frontend flag,
   confirm the widget hostname and load the login and signup routes. No secrets
   or tokens should appear in logs or persisted storage.
2. In the corresponding staging Supabase project, select Turnstile, store the
   matching secret securely and enable CAPTCHA. Use an authorized test account
   to sign up and log in. Repeat after bad credentials, changing modes, expiry,
   script/network failure, retry, and navigating away and back. Check mobile,
   desktop and OAuth sign-in; ensure GitHub token and referral behavior remains.
3. In staging, send a direct password-auth request without a token and with a
   fabricated token; both must be rejected by Supabase. Using an approved test
   account, obtain a real token, perform one successful auth request, and
   replay that token in a second request; replay must be rejected. Do not
   publish the token or test credentials. Use real widget evidence, not only
   Cloudflare's test keys. Check Turnstile analytics for successful Siteverify.
4. For production, first deploy the reviewed frontend with the correct public
   key and enable flag, confirm widget operation and token delivery, then
   enable the matching Supabase CAPTCHA setting. Verify end-to-end again.
   If rollback is necessary, disable backend enforcement before disabling
   the frontend flag so existing customers are not locked out.
5. Do not call integration complete until the actual backend success and
   replay rejection are recorded. No installer, webhook, WAF, billing,
   database schema or Foxy release changes are required.

References:
- https://developers.cloudflare.com/turnstile/spin/prompt.md
- https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/
- https://developers.cloudflare.com/turnstile/reference/content-security-policy/
- https://supabase.com/docs/guides/auth/auth-captcha
