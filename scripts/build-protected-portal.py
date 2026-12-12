"""Package Vite assets as private modules behind the maintenance Worker."""
import base64
import json
import mimetypes
from pathlib import Path
import shutil
import sys

root = Path(__file__).resolve().parents[1]
build = Path(sys.argv[1]).resolve()
dist = build / "dist"
edge = build / "maintenance"
edge.mkdir(exist_ok=True)
assets = {}
for p in sorted(dist.rglob("*")):
    if not p.is_file():
        continue
    assert not p.is_symlink() and p.suffix in {".html",".svg",".js",".css",".png",".webp",".woff2",".ico",".jpg",".jpeg"}
    mime = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
    data = p.read_bytes()
    if p.suffix == ".js":
        assert b"b2b-api-gateway-dev." not in data and b"b2b-api-gateway.benkee" not in data
    if p.name == "index.html":
        assert b'<div id="app">' in data
        if "--preparation" not in sys.argv[2:]:
            data = data.replace(b'<div id="app">', b'<div id="app" data-portal-readonly>')
        data = data.replace(b'</body>',b'''<aside style="position:fixed;bottom:0;left:0;z-index:99999;border-radius:0 8px 0 0;background:#183547;color:white;padding:7px 14px;display:flex;gap:15px;align-items:center;font:13px system-ui"><span>Productiepreview &middot; Alleen bekijken</span><form action="/_exit" method="post"><button style="color:white;text-decoration:underline">Sluiten</button></form></aside></body>''')
        if "--preparation" in sys.argv[2:]:
            data = data.replace(b'Productiepreview &middot; Alleen bekijken', b'Besloten beheer &middot; Bestellen uit')
    assets["/"+p.relative_to(dist).as_posix()] = [mime,base64.b64encode(data).decode()]
assert "/index.html" in assets and any(b"https://4tparts.com/_portal/api/invoices/quote" in p.read_bytes() for p in dist.glob("assets/Checkout-*.js"))
src = root / "workers" / "maintenance"
(edge/"assets.mjs").write_text("export default " + json.dumps(assets,separators=(",",":"))+";\n")
(edge/"page.mjs").write_text("export default " + json.dumps((src/"maintenance.html").read_text())+";\n")
shutil.copyfile(src/"index.mjs",edge/"index.mjs")
for role in ("stripe-service","api-gateway"):
    shutil.copyfile(root/"workers"/role/"production.mjs",build/role/"production.mjs")
    (build/role/"package.json").write_text('{"type":"module"}')
shutil.copyfile(root/"workers/stripe-service/setup-events.mjs",build/"stripe-service/setup-events.mjs")
print(len(assets), "protected files")
