#!/bin/bash
# Morning step after the overnight crawl: load rent.com.au listings (never Homely) into production D1 for /api/find.
#   bash scripts/collect/au_publish.sh [--wait-pid PID]      (run from a combinatory-venture-farming checkout's gate below)
# 1) waits for the crawl process to exit, 2) builds listings-only SQL batches (≤ ~90 KB each),
# 3) one approval-gate card for CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID, 4) posts each batch to the D1 query API,
# stopping at the first error, 5) checks https://showhaus.app/api/find answers with listings. Prints counts only.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CVF="${CVF_DIR:-$HOME/Projects/in-c0/combinatory-venture-farming}"
DB=8b1d4472-dcac-4628-a8b8-cd8497f9f49b   # OPS_DB (cvf-feedback-pilot), wrangler.jsonc
OUT="$ROOT/.cache/collect/au/load"
if [ "${1:-}" = "--wait-pid" ]; then
  while kill -0 "$2" 2>/dev/null; do sleep 60; done
  echo "$(date -u +%FT%TZ) crawl finished"
fi
python3 "$ROOT/scripts/collect/au_load.py" --sql "$OUT" --listings-only || exit 1
export OUT DB
cat > "$OUT/../post.sh" <<'EOF'
#!/bin/bash
set -u
ok=0; n=0; START="${START:-1}"   # START=N resumes at the Nth batch (batches are delete-then-insert, so re-running is safe)
for f in "$OUT"/*.sql; do
  n=$((n+1)); [ "$n" -lt "$START" ] && continue
  for try in 1 2 3 4 5 6; do
  r=$(python3 -c "import json,sys;print(json.dumps({'sql':open(sys.argv[1]).read()}))" "$f" | curl -s -X POST \
      -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H 'Content-Type: application/json' --data-binary @- \
      "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/d1/database/$DB/query")
  s=$(echo "$r" | python3 -c "import sys,json;d=json.load(sys.stdin);print('ok' if d.get('success') else 'FAIL '+'; '.join(e.get('message','') for e in d.get('errors',[]))[:300])" 2>/dev/null || echo "FAIL unreadable response")
  case "$s" in *overloaded*|*"Too many"*) sleep $((try*10)); continue;; esac
  break; done
  if [ "$s" != ok ]; then echo "$(basename "$f"): $s"; echo "loaded $ok batches before the failure (resume with START=$n)"; exit 1; fi
  ok=$((ok+1)); sleep 1   # D1 rejects bursts ("overloaded ... 10 second window")
done
echo "loaded $ok batches"
EOF
chmod 700 "$OUT/../post.sh"
cd "$CVF" && CVF_GATE_WAIT="${CVF_GATE_WAIT:-3600}" node jiline/gate/secret.mjs run CLOUDFLARE_API_TOKEN,CLOUDFLARE_ACCOUNT_ID -- bash "$OUT/../post.sh"
rc=$?
echo "find check: $(curl -s 'https://showhaus.app/api/find?q=sunny%20apartment%20with%20a%20study' | python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('searched'),'searched,',len(d.get('results',[])),'results') if 'results' in d else print(d)")"
exit $rc
