# Hosted frontend integrations

In Clerk, create an OAuth application for the environment. Configure Supabase Auth with a custom OIDC provider named `clerk`, using the Clerk issuer, client ID and secret. Register the Supabase callback URL shown in its dashboard in Clerk. Store the client secret only in the provider settings. Enable `VITE_CLERK_OIDC_ENABLED=true` for staging, rebuild and verify a returning paid account resolves to its existing Supabase user ID before enabling production. Existing GitHub repository authorization still uses the GitHub flow.

Set `VITE_SENTRY_DSN` to the browser project's public DSN at build time. Verify an intentional staging JavaScript error appears with only the sanitized asset path and location. Omit the DSN to disable collection. No session replay or tracing is configured.

The proposed $24 Foxy Pro tier has no checkout. Existing $12 subscriptions continue through the existing Dodo product.

Deployment status: the website build passes locally. Account configuration, paid-user continuity and delivery of a sanitized staging event still require verification.
