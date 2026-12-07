Build index.ts with esbuild 0.27.2 (bundle, minify, format=esm, platform=browser).
Upload as a preview version of b2b-api-gateway-dev. Keep active traffic on its existing version.
Use only fixture.sql in the dedicated 4tparts-b2b-erp-access-fixture D1 database.
Inherit the two Access secrets, supply the isolated ERP reader and a separate test JWT secret.
Scope the test to the exact HTTPS test hostname, Sellable - MD and the synthetic product voorbeeld.
