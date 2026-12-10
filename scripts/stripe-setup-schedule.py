"""Operate on the temporary Stripe setup entrypoint only, never another production job."""
import argparse
import json
import os
from pathlib import Path
import runpy

import requests


def main():
    p=argparse.ArgumentParser()
    p.add_argument("action",choices=["start","stop"])
    p.add_argument("--build",type=Path,required=True)
    args=p.parse_args()
    release=runpy.run_path(str(Path(__file__).with_name("production-preview.py")))
    role="stripe-service"
    path="scripts/b2b-stripe-service/"
    record=json.loads((args.build/"stripe-service-candidate.json").read_text())
    current=release["active"](role)
    if current!=record["version"]:
        raise SystemExit("Setup version not active")
    bindings=release["api"](path+"versions/"+current)["resources"]["bindings"]
    env={b["name"]:b.get("text") for b in bindings}
    if not env.get("WEBHOOK_SETUP_UNTIL") or env.get("ERP_CHECKOUT_LIVE_ENABLED")!="false" or (
        env.get("ERP_CHECKOUT_LIVE_STRIPE_ACCOUNT")!=(args.build/"stripe-account").read_text().strip()):
        raise SystemExit("Wrong release")
    path+="schedules"
    def read():
        return [r["cron"] for r in release["api"](path)["schedules"]]
    schedule=["* * * * *"]
    old,new=([],schedule) if args.action=="start" else (schedule,[])
    current=read()
    if current==new:
        print("Already in expected state",new)
        return
    if current!=old:
        raise SystemExit("Unexpected schedule, leaving unchanged")
    result=requests.put(release["BASE"]+path,json=[{"cron":c} for c in new],timeout=15,
        headers={"Authorization":"Bearer "+os.environ["CLOUDFLARE_API_TOKEN"]},allow_redirects=False)
    if not result.ok or not result.json()["success"]:
        raise SystemExit("Cloudflare schedule update HTTP "+str(result.status_code))
    print("Setup schedule",read())


if __name__=="__main__":
    main()
