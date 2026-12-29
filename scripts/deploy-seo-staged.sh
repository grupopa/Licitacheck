#!/usr/bin/env bash
set -Eeuo pipefail
id="$1"
[[ "$id" =~ ^[0-9]+$ ]] || exit 1
live=/opt/licitacheck
stage="/opt/licitacheck-seo-stage-$id"
bundle="/tmp/licitacheck-seo-$id.tar"
backup="$live/.deploy-backup/seo-$id"
changed=0
stage_created=0
cleanup() {
  rc=$?
  if (( rc != 0 && changed )); then
    set +e
    if [[ -d "$backup/next" ]]; then
      rm -rf "$live/.next"
      mv "$backup/next" "$live/.next"
    fi
    if [[ -f "$backup/sources.json" ]]; then
      python3 - "$live" "$backup" <<'PY'
import json,sys,shutil
from pathlib import Path
live,b=map(Path,sys.argv[1:])
for name,existed in json.loads((b/'sources.json').read_text()).items():
 p=live/name
 if existed:
  p.parent.mkdir(parents=True,exist_ok=True)
  shutil.copy2(b/'sources'/name,p)
 elif p.is_file(): p.unlink()
PY
    fi
    pm2 restart licitacheck >/dev/null 2>&1
  fi
  if (( stage_created )); then rm -rf "$stage"; fi
  rm -f "$bundle"
  exit "$rc"
}
trap cleanup EXIT
[[ -d "$live/.next" && -d "$live/node_modules" && -f "$bundle" ]]
cwd=$(pm2 jlist | node -e 'let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>{let a=JSON.parse(s).filter(p=>p.name==="licitacheck"&&p.pm2_env.status==="online");if(a.length!==1)process.exit(1);process.stdout.write(a[0].pm2_env.pm_cwd)})')
[[ "$(realpath "$cwd")" == "$(realpath "$live")" ]]
[[ ! -e "$stage" && ! -e "$backup" ]]
mkdir "$stage"
stage_created=1
rsync -a --exclude='/.next' --exclude='/node_modules' --exclude='/.git' --exclude='/.deploy-backup' --exclude='/logs' "$live/" "$stage/"
ln -s "$live/node_modules" "$stage/node_modules"
tar -xf "$bundle" -C "$stage"
python3 - "$stage" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p/'app/sitemap.ts'
t=s.read_text()
if '"/solucoes"' not in t:
 marker='const publicRoutes = ['
 if marker not in t: raise SystemExit(1)
 t=t.replace(marker,marker+'\n  "/solucoes",',1)
if 'solucoesPublicas' not in t:
 marker='  return [...baseEntries'
 if marker not in t: raise SystemExit(1)
 t='import { solucoesPublicas } from "@/lib/solucoes-publicas";\n'+t
 t=t.replace(marker,'  const solucaoEntries = solucoesPublicas.map(({ slug }) => ({ url: '+chr(96)+chr(36)+'{SITE_URL}/solucoes/'+chr(36)+'{slug}'+chr(96)+', changeFrequency: "monthly" as const, priority: 0.7 }));\n'+marker,1)
 t=t.replace('...setorEntries]','...setorEntries, ...solucaoEntries]')
 if '...solucaoEntries]' not in t: raise SystemExit(1)
s.write_text(t)
for f in ['components/public/site-footer.tsx','components/public/enterprise-footer.tsx']:
 q=p/f
 if not q.exists(): continue
 t=q.read_text()
 if 'href: "/solucoes"' not in t:
  marker='{ href: "/licitacoes",'
  if marker not in t: continue
  t=t.replace(marker,'{ href: "/solucoes", label: "Soluções para licitações" },\n    '+marker,1)
  q.write_text(t)
PY
avail=$(awk '/MemAvailable:/ {print int($2/1024)}' /proc/meminfo)
(( avail >= 1800 ))
limit=$(( (avail-900)*70/100 ))
(( limit <= 4096 )) || limit=4096
npm_path=$(command -v npm)
systemd-run --wait --collect --quiet -p "MemoryMax=$((limit))M" -p MemorySwapMax=0 --working-directory="$stage" /usr/bin/env "NODE_OPTIONS=--max-old-space-size=$((limit*70/100))" NEXT_TELEMETRY_DISABLED=1 ALLOW_BUILD_WITHOUT_DATABASE_URL=true "$npm_path" run build
[[ -f "$stage/.next/BUILD_ID" ]]
mkdir -p "$backup"
python3 - "$live" "$stage" "$backup" <<'PY'
from pathlib import Path
import sys,shutil,json
l,s,b=map(Path,sys.argv[1:])
names=['app/solucoes/page.tsx','app/solucoes/[slug]/page.tsx','lib/solucoes-publicas.ts','app/sitemap.ts','components/public/site-footer.tsx','components/public/enterprise-footer.tsx']
state={}
for n in names:
 if not (s/n).is_file(): continue
 state[n]=(l/n).is_file()
 if state[n]:
  (b/'sources'/n).parent.mkdir(parents=True,exist_ok=True)
  shutil.copy2(l/n,b/'sources'/n)
(b/'sources.json').write_text(json.dumps(state))
PY
changed=1
mv "$live/.next" "$backup/next"
mv "$stage/.next" "$live/.next"
pm2 restart licitacheck >/dev/null
healthy=0
for attempt in $(seq 1 12); do
  sleep 5
  if curl -fsSL --max-time 15 https://www.licitacheck.com.br/ >/dev/null 2>&1 &&
     curl -fsSL --max-time 15 https://www.licitacheck.com.br/solucoes 2>/dev/null | grep -F 'Soluções do LicitaCheck' >/dev/null; then
    healthy=1; break
  fi
done
(( healthy ))
python3 - "$live" "$stage" "$backup" <<'PY'
from pathlib import Path
import sys,shutil,json
l,s,b=map(Path,sys.argv[1:])
for n in json.loads((b/'sources.json').read_text()):
 (l/n).parent.mkdir(parents=True,exist_ok=True)
 shutil.copy2(s/n,l/n)
PY
changed=0
