# Scanner provider secrets

The server route reads GEMINI_API_KEY and GROQ_API_KEY. At least one must be configured. Gemini uses the fixed `gemini-3.5-flash-lite` model. `GEMINI_MODEL` may be omitted or set to that exact value; any other value is rejected instead of silently selecting an obsolete model. GROQ_MODEL remains optional. Keep provider credentials server-only; never use VITE_ prefixes. The Gemini key is sent to Google in the `x-goog-api-key` request header, not in a URL.

For local development, copy the names and safe placeholders from .env.example into .env, then replace placeholders locally. .env and .dev.vars are ignored by Git.

For Cloudflare Workers, add GEMINI_API_KEY and/or GROQ_API_KEY in the Worker Settings > Variables and Secrets page as encrypted secrets. Set optional model IDs as non-secret variables. Alternatively run wrangler secret put GEMINI_API_KEY and wrangler secret put GROQ_API_KEY from the linked project directory. Do not put secret values in wrangler.toml, source files, or logs.

The installed Nitro Cloudflare module adapter adds Worker bindings at request.runtime.cloudflare.env; local development variables remain available through process.env. The API route prefers Worker bindings and uses local process environment as fallback.

Verify configuration by submitting a test image and checking only the response status/error code. Never print key values. A successful local mocked test does not prove provider credentials or production Worker configuration.
