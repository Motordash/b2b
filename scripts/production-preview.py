"""Stage an immutable Worker version. Switching traffic is an explicit, separate action."""
import argparse
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import subprocess
import time
import requests

ACCOUNT = "7824f06799e44bc7e9bdc5570341991a"
IDS = {"maintenance":"45a92c06860f46a4a2b51b64520751b6","api-gateway":"003bb1003ce547139f7e824ba9136192","stripe-service":"c9083424f41f4506bdbe3c729ef4a6a3"}
PROD_DB = "7cc12490-bd4c-42dc-a3eb-1dc290a864a0"
ROOT = Path(__file__).resolve().parents[1]
BASE = "https://api.cloudflare.com/client/v4/accounts/" + ACCOUNT + "/workers/"
def api(path, body=None):
    response = requests.request("GET" if body is None else "POST", BASE+path,
        headers={"Authorization":"Bearer "+os.environ["CLOUDFLARE_API_TOKEN"]},
        json=body, timeout=45,allow_redirects=False)
    if not response.ok:
        try:
            errors = [(x.get("code"),x.get("message","").splitlines()[0][:155]) for x in response.json()["errors"]]
        except Exception:
            errors = []
        raise SystemExit(f"Cloudflare {path}: {response.status_code} {errors}")
    data=response.json()
    if not data["success"]: raise SystemExit("Cloudflare operation failed")
    return data["result"]


def active(role):
    versions=api(f"scripts/b2b-{role}/deployments")["deployments"][0]["versions"]
    if len(versions)!=1 or versions[0]["percentage"]!=100: raise SystemExit("Traffic split detected")
    return versions[0]["version_id"]


def preview_credentials(private):
    if private.stat().st_mode & 0o077: raise SystemExit("Private release directory required")
    path=private/"preview.json"
    if not path.exists():
        code=secrets.token_hex(10).upper()
        session=secrets.token_hex(32)
        keys={"SESSION_KEY":session,"CODE_MAC":hmac.new(session.encode(),("code:"+code).encode(),hashlib.sha256).hexdigest(),
              "PORTAL_PROXY_KEY":secrets.token_hex(32),"RELEASE_CHECK_KEY":secrets.token_hex(32)}
        with path.open("x") as f:
            json.dump(keys,f)
        with (private/"access.txt").open("x") as f:
            f.write("-".join(code[i:i+4] for i in range(0,len(code),4))+"\n")
    return json.loads(path.read_text())


def erp_credentials(role, directory):
    if role not in ("api-gateway", "stripe-service") or directory.stat().st_mode & 0o077:
        raise SystemExit("Private ERP directory and a checkout Worker required")

    def read(name):
        path = directory / name
        if path.is_symlink() or not path.is_file() or path.stat().st_mode & 0o077:
            raise SystemExit("Private ERP credential file required")
        return path.read_text().strip()

    identities = json.loads(read("workers.json"))
    if identities["gateway"]["client"] == identities["stripe"]["client"]:
        raise SystemExit("Separate ERP credentials required")
    identity = identities["gateway" if role == "api-gateway" else "stripe"]
    values = {"ERPNEXT_ACCESS_CLIENT_ID": identity["client"], "ERPNEXT_ACCESS_CLIENT_SECRET": identity["secret"]}
    if role == "api-gateway":
        values["ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN"] = read("channel.key")
    if any(not isinstance(v, str) or len(v) < 32 for v in values.values()):
        raise SystemExit("Invalid ERP credentials")
    return {name: {"type": "secret_text", "text": value} for name, value in values.items()}


def stage(role,expected,build,git,setup=False,erp_access=None,catalogue=False,preparation=False):
    if preparation and (setup or catalogue or role == "maintenance"):
        raise SystemExit("Preparation requires a closed gateway or Stripe worker")
    if catalogue and (role != "api-gateway" or setup):
        raise SystemExit("Catalogue preview applies only to the gateway")
    if active(role)!=expected: raise SystemExit("Production changed, check the baseline")
    resources=api(f"scripts/b2b-{role}/versions/{expected}")["resources"]
    old={b["name"]:b for b in resources["bindings"]}
    if role!="maintenance":
        assert old["DB"]["database_id"]==PROD_DB and old["ENVIRONMENT"]["text"]=="production"
        assert not any(b.get("service","").endswith("-dev") for b in old.values())
    env={k:dict(type="inherit",version_id=expected) for k in old}
    secrets_for_role={"maintenance":["SESSION_KEY","CODE_MAC","PORTAL_PROXY_KEY"],
        "api-gateway":["PORTAL_PROXY_KEY","RELEASE_CHECK_KEY"],"stripe-service":["RELEASE_CHECK_KEY"]}
    private=preview_credentials(build)
    for key in secrets_for_role[role]:
        env[key]={"type":"secret_text","text":private[key]}
    if erp_access:
        env.update(erp_credentials(role,erp_access))
    if role == "stripe-service" and "ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN" in env:
        raise SystemExit("Channel administration key is gateway-only")
    files=["production.mjs","index.js"]
    if role=="maintenance":
        env.update(GATEWAY={"type":"service","service":"b2b-api-gateway"},
            ATTEMPTS={"type":"ratelimit","namespace_id":"42751","simple":{"limit":5,"period":60}})
        files=["index.mjs","page.mjs","assets.mjs"]
    else:
        env.update(ERP_CHECKOUT_LIVE_ENABLED={"type":"plain_text","text":"false"},
            ERP_CHECKOUT_ORIGIN={"type":"plain_text","text":"https://b2b-erp.motordash.be"})
        if role=="api-gateway":
            assert old["STRIPE_SERVICE"]["service"]=="b2b-stripe-service"
            if (catalogue or preparation) and not all(env.get(name) for name in (
                    "ERPNEXT_ACCESS_CLIENT_ID","ERPNEXT_ACCESS_CLIENT_SECRET","ERP_CHECKOUT_CHANNEL_ADMIN_TOKEN")):
                raise SystemExit("Missing ERP connection")
            env.update(PORTAL_STAGE={"type":"plain_text","text":"catalogue" if catalogue else "preview"},
                COMMERCE_LIMITER={"type":"ratelimit","namespace_id":"1005","simple":{"limit":30,"period":60}})
        else:
            assert {"STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET","SERVICE_SECRET"}<=old.keys()
            if (build/"stripe-account").exists():
                import re
                account=(build/"stripe-account").read_text().strip()
                assert re.fullmatch("acct_[0-9A-Za-z]+",account)
                env["ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT"]={"type":"plain_text","text":account}
    if preparation:
        env["PORTAL_STAGE"]={"type":"plain_text","text":"preparation"}
        if role == "api-gateway":
            env["PRODUCT_IMAGES"]={"type":"r2_bucket","bucket_name":"motordash"}
    if setup:
        if role != "stripe-service" or "ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT" not in env or not (build/"stripe-account").exists():
            raise SystemExit("Pinned Stripe account required")
        if api("scripts/b2b-stripe-service/schedules")["schedules"]:
            raise SystemExit("Existing schedule; do not override")
        files.insert(0, "setup-events.mjs")
        env["WEBHOOK_SETUP_UNTIL"]={"type":"plain_text","text":str(int(time.time()+1140)*1000)}
    scripts=[{"name":f,"content_type":"application/javascript+module",
        "content_base64":base64.b64encode((build/role/f).read_bytes()).decode()} for f in files]
    runtime=resources["script_runtime"]
    result=api(f"workers/{IDS[role]}/versions",{"main_module":files[0],"env":env,"modules":scripts,
        "compatibility_date":runtime["compatibility_date"],"compatibility_flags":runtime.get("compatibility_flags",[]),
        "annotations":{"workers/tag":git[:12],"workers/message":"4Tparts protected production preview "+git[:12]}})
    version=result["id"]
    print("Staged",role,version)
    for attempt in range(8):
        try:
            candidate=api(f"scripts/b2b-{role}/versions/{version}")["resources"]
            break
        except SystemExit as error:
            if "100146" not in str(error) or attempt == 7: raise
            time.sleep(2)
    bindings={b["name"]:b for b in candidate["bindings"]}
    assert bindings.keys()==env.keys()
    for key,setting in env.items():
        b=bindings[key]
        if setting["type"]=="inherit": assert old[key]==b,key
        elif setting["type"]=="secret_text": assert b["type"]=="secret_text",key
        else:
            for k,v in setting.items(): assert b.get(k)==v,(key,k)
    assert active(role)==expected
    (build/(role+"-candidate.json")).write_text(json.dumps(dict(previous=expected,version=version,git=git)))
    print("Verified",role,version)


def main():
    os.umask(0o077)
    parser=argparse.ArgumentParser()
    parser.add_argument("action",choices=["stage","activate","rollback"])
    parser.add_argument("role",choices=IDS)
    parser.add_argument("expected")
    parser.add_argument("--build",type=Path,required=True)
    parser.add_argument("--setup-events",action="store_true",help="Temporary Stripe-only entry point, expires automatically")
    parser.add_argument("--erp-access",type=Path,help="Private directory with scoped production Worker identities")
    parser.add_argument("--catalogue",action="store_true",help="Use the native ERP catalogue with sales disabled")
    parser.add_argument("--preparation",action="store_true",help="Private catalogue and onboarding, with sales disabled")
    opt=parser.parse_args()
    role=opt.role
    git=subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()
    if opt.action=="stage":
        subprocess.run(["git","diff","--quiet","HEAD","--","workers","src","packages","scripts","index.html"],cwd=ROOT,check=True)
        return stage(role,opt.expected,opt.build,git,opt.setup_events,opt.erp_access,opt.catalogue,opt.preparation)
    record=json.loads((opt.build/(role+"-candidate.json")).read_text())
    old,new=record["previous"],record["version"]
    if opt.action=="rollback": old,new=new,old
    else: assert record["git"]==git
    assert old==opt.expected and active(role)==old
    api(f"scripts/b2b-{role}/deployments",{"strategy":"percentage","versions":[{"version_id":new,"percentage":100}]})
    for _ in range(8):
        current=active(role)
        if current==new: break
        if current!=old: raise SystemExit("Unexpected deployment. Check active versions.")
        time.sleep(2)
    else: raise SystemExit("Read back deployment status before retrying.")
    print("Active",role,new)


if __name__=="__main__":
    main()
