"""Non-commercial Iruna Wiki reference importer; no game client data uploaded."""
import concurrent.futures as cf, hashlib, json, pathlib, re, time
from urllib.parse import urljoin, quote, urlparse
import requests
from bs4 import BeautifulSoup
from PIL import Image
from io import BytesIO

ROOT="https://irunawiki.com"
OUT=pathlib.Path("app/src/main/assets/wiki")
OUT.mkdir(parents=True,exist_ok=True)
(OUT/"icons").mkdir(exist_ok=True)
def get(url):
    for i in range(3):
        try:
            r=requests.get(url,timeout=25,headers={"User-Agent":"IrunaAssistant personal noncommercial catalog/1.0"})
            r.raise_for_status()
            return r.content
        except requests.RequestException:
            if i==2: raise
            time.sleep(2*(i+1))
def page(url): return BeautifulSoup(get(url),"html.parser")
def name(s): return " ".join(s.split())
def import_class(entry):
    job,url=entry
    try:
        soup=page(url)
        rows=[]
        for h in soup.find_all("h4"):
            skill=name(h.get_text(" ",strip=True))
            if not skill: continue
            typ=None
            for el in h.next_elements:
                if getattr(el,"name",None)=="h4": break
                if isinstance(el,str) and name(el) in ("Active","Passive"):
                    typ=name(el);break
            if typ is None: continue
            img=None
            for el in h.previous_elements:
                if getattr(el,"name",None)=="h4": break
                if getattr(el,"name",None)=="img" and name(el.get("alt","")).casefold()==skill.casefold():
                    img=el;break
            if img is None:
                for el in h.next_elements:
                    if getattr(el,"name",None)=="h4": break
                    if getattr(el,"name",None)=="img" and name(el.get("alt","")).casefold()==skill.casefold():
                        img=el;break
            src=urljoin(url,img.get("src","")) if img else None
            if src and (urlparse(src).hostname not in ("irunawiki.com","v1.irunawiki.com") or "game_icon" not in src): src=None
            # Collect only text between the type label and first level row.
            desc=[]
            seen=False
            for el in h.next_elements:
                if getattr(el,"name",None)=="h4": break
                if not isinstance(el,str): continue
                t=name(el)
                if not seen:
                    if t==typ: seen=True
                    continue
                if re.match(r"^(Lv\.?\s*\d+|Level\s*\d+)$",t,re.I): break
                if t: desc.append(t)
                if sum(map(len,desc))>1500: break
            description=" ".join(desc)[:1500]
            # Heuristic tags, not authoritative skill roles. Multiple roles allowed.
            tags=[]
            if typ=="Active":
                if re.search(r"\b(attack|damage|dmg|hit|strike|shoot|inflict)\b",description,re.I): tags.append("Attack")
                if re.search(r"\b(heal|restore|recover|recovers|restores|regenerate|recuperate)\b",description,re.I) and re.search(r"\b(hp|health|heal)\b",description,re.I): tags.append("Heal")
                if re.search(r"\b(raise|raises|increase|increases|boost|strengthen|strengthens|reduce|reduces|buff|enhance|protect|defense)\b",description,re.I): tags.append("Buff")
                if not tags: tags=["Utility"]
            else: tags=["Passive"]
            rows.append({"name":skill,"type":typ,"icon_url":src,"source":url,"description":description,"suggested_roles":tags})
        if not rows: raise ValueError("No skill rows parsed")
        return job,rows,None
    except Exception as e: return job,[],str(e)
def download(url):
    key=hashlib.sha256(url.encode()).hexdigest()[:20]+".png"
    try:
        im=Image.open(BytesIO(get(url))).convert("RGBA")
        if min(im.size)<8 or max(im.size)>512: raise ValueError("Unexpected icon size")
        im.save(OUT/"icons"/key)
        return url,"wiki/icons/"+key,None
    except Exception as e: return url,None,str(e)
def main():
    soup=page(ROOT+"/guides/classes")
    entries={}
    for a in soup.find_all("a",href=True):
        url=urljoin(ROOT,a["href"])
        if urlparse(url).hostname!="irunawiki.com" or not urlparse(url).path.lower().startswith("/job/"):continue
        job=re.sub(r"^\d+\s*","",name(a.get_text(" ",strip=True)))
        if job: entries[job]=url
    if len(entries)<40: raise RuntimeError(f"Expected 40 job pages; found {len(entries)}")
    print("Discovered jobs:", sorted(entries), flush=True)
    with cf.ThreadPoolExecutor(max_workers=4) as pool: results=list(pool.map(import_class,entries.items()))
    classes={"Adventurer":[], **{j:r for j,r,e in results}}
    errors={j:e for j,r,e in results if e}
    urls={r["icon_url"] for rows in classes.values() for r in rows if r["icon_url"] and r["type"]=="Active"}
    with cf.ThreadPoolExecutor(max_workers=4) as pool: files=list(pool.map(download,sorted(urls)))
    paths={u:p for u,p,e in files if p}
    for rows in classes.values():
        for r in rows:r["icon"]=paths.get(r["icon_url"])
    report={"source":ROOT,"classes":len(classes),"successful_classes":len(classes)-1-len(errors),"adventurer_note":"Class guide has no separate Adventurer skill page","skill_rows":sum(map(len,classes.values())),"icons":len(paths),"described_rows":sum(bool(r["description"]) for rows in classes.values() for r in rows),"class_errors":errors,"icon_errors":{u:e for u,p,e in files if e}}
    (OUT/"catalog.json").write_text(json.dumps({"classes":classes,"report":report},ensure_ascii=False),encoding="utf-8")
    (OUT/"report.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    print(json.dumps(report,indent=2))
    if not paths: raise RuntimeError("No reference icons imported; see report")
    if errors: print("WARNING: partial import; see report",flush=True)
if __name__=="__main__": main()
