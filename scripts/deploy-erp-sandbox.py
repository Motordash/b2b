"""Build the ERP test Workers and verify inherited bindings before switching development traffic."""
import argparse
import base64
import json
import os
from pathlib import Path
import subprocess
import tempfile
import tomllib
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
ACCOUNT = "7824f06799e44bc7e9bdc5570341991a"
WORKERS = {"stripe-service": "2ccb0b9493cd4185b980b428a5cff775",
           "api-gateway": "8b6f4f76abb74896ab1135b8d1d48311"}
REQUIRED = {"ERPNEXT_ACCESS_CLIENT_ID", "ERPNEXT_ACCESS_CLIENT_SECRET", "ERP_CHECKOUT_ORIGIN", "SERVICE_SECRET", "DB"}


def api(path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Authorization": "Bearer " + os.environ["CLOUDFLARE_API_TOKEN"], "Content-Type": "application/json"}
    request = Request(f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/workers/{path}", data=data, headers=headers)
    with urlopen(request, timeout=40) as response:
        result = json.load(response)
    if not result.get("success"):
        raise RuntimeError("Cloudflare rejected the Worker version")
    return result["result"]


def active(name):
    versions = api(f"scripts/{name}/deployments")["deployments"][0]["versions"]
    if len(versions) != 1 or versions[0]["percentage"] != 100:
        raise RuntimeError("Expected one active version")
    return versions[0]["version_id"]


def deploy(role, expected):
    folder = ROOT / "workers" / role
    config = tomllib.loads((folder / "wrangler.toml").read_text())["env"]["dev"]
    name = config["name"]
    assert name == f"b2b-{role}-dev" and config["vars"]["ENVIRONMENT"] == "development"
    if active(name) != expected:
        raise RuntimeError("Active version differs from the requested baseline")
    path = f"scripts/{name}/versions/"
    source = api(path + expected)["resources"]
    previous = {b["name"]: b for b in source["bindings"]}
    required = REQUIRED | ({"STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"} if role == "stripe-service"
                           else {"ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN", "STRIPE_SERVICE"})
    if required - previous.keys() or previous["ERP_CHECKOUT_ORIGIN"].get("text") != "https://b2b-erp-test.motordash.be":
        raise RuntimeError("Development bindings missing or linked to a different ERP endpoint")
    if previous["DB"].get("database_id") != config["d1_databases"][0]["database_id"]:
        raise RuntimeError("The live development D1 binding differs from Git")
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    if subprocess.run(["git", "diff", "--quiet", "HEAD", "--", f"workers/{role}", "packages"], cwd=ROOT).returncode:
        raise RuntimeError("Commit Worker and package changes before building")
    with tempfile.TemporaryDirectory() as output:
        subprocess.run([str(folder/"node_modules/.bin/wrangler"), "deploy", "--dry-run", "--env", "dev",
                        "--outdir", output], cwd=folder, check=True, stdout=subprocess.DEVNULL)
        code = base64.b64encode((Path(output)/"index.js").read_bytes()).decode()
    env = {key: {"type":"inherit", "version_id": expected} for key in previous}
    expected_bindings = dict(previous)
    for key, value in config["vars"].items():
        if key in previous and previous[key]["type"] != "plain_text":
            raise RuntimeError(f"Existing binding {key} has a different type")
        env[key] = {"type":"plain_text", "text":value}
        expected_bindings[key] = {"name":key, **env[key]}
    runtime = source["script_runtime"]
    version = api(f"workers/{WORKERS[role]}/versions", {
        "main_module":"index.js", "compatibility_date":runtime["compatibility_date"],
        "compatibility_flags":runtime.get("compatibility_flags", []), "env":env,
        "annotations":{"workers/tag":commit[:12], "workers/message":"B2B ERP sandbox"},
        "modules":[{"name":"index.js", "content_type":"application/javascript+module", "content_base64":code}],
    })["id"]
    candidate = {b["name"]: b for b in api(path + version)["resources"]["bindings"]}
    if candidate != expected_bindings or active(name) != expected:
        raise RuntimeError("Bindings or the active version changed before deployment")
    api(f"scripts/{name}/deployments", {"strategy":"percentage", "versions":[{"version_id":version,"percentage":100}]})
    if active(name) != version:
        raise RuntimeError("Development version was not activated")
    print(f"{name} {version} Git {commit[:12]}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("worker", choices=WORKERS)
    parser.add_argument("current_version")
    args = parser.parse_args()
    deploy(args.worker, args.current_version)
