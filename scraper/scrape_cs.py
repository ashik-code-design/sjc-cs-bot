"""Refresh site/data/cs_department.json from the live SJC Computer Science pages.

Usage: python scraper/scrape_cs.py
Heuristic: takes the text between the 'COMPUTER SCIENCE' heading and the
'GET IN TOUCH' footer on every page of the site whose URL has deptCode=CS.
Pages that fail are skipped; hand-curated chunks (ids not starting 'web-') are kept.
"""
import json, re, sys, pathlib
from urllib.parse import urljoin, urlparse
import requests
from bs4 import BeautifulSoup

START = "https://www.sjctni.edu/Department/hishome.jsp?deptCode=CS&id=1"
OUT = pathlib.Path(__file__).resolve().parent.parent / "site/data/cs_department.json"
HEAD, FOOT = "computer science", "get in touch"

def fetch(url):
    r = requests.get(url, timeout=30, headers={"User-Agent": "sjc-cs-bot/1.0"})
    r.raise_for_status()
    return BeautifulSoup(r.text, "html.parser")

def body_lines(soup):
    for t in soup(["script", "style", "nav", "noscript"]): t.decompose()
    lines = [re.sub(r"\s+", " ", l).strip() for l in soup.get_text("\n").split("\n")]
    lines = [l for l in lines if l]
    low = [l.lower() for l in lines]
    start = next((i for i, l in enumerate(low) if l == HEAD), 0)
    end = next((i for i, l in enumerate(low) if l == FOOT and i > start), len(lines))
    return lines[start:end]

def main():
    data = json.loads(OUT.read_text(encoding="utf-8"))
    seen, queue = set(), [START]
    chunks = [c for c in data["chunks"] if not c["id"].startswith("web-")]
    while queue and len(seen) < 25:
        url = queue.pop(0)
        if url in seen: continue
        seen.add(url)
        try: soup = fetch(url)
        except Exception as e: print("skip", url, e, file=sys.stderr); continue
        for a in soup.find_all("a", href=True):
            u = urljoin(url, a["href"])
            if urlparse(u).netloc.endswith("sjctni.edu") and "deptCode=CS" in u: queue.append(u)
        lines = body_lines(soup)
        for i in range(0, len(lines), 6):
            text = " ".join(lines[i:i + 6])
            if len(text) > 30:
                chunks.append({"id": f"web-{len(chunks)}", "title": lines[0].title(), "keywords": "", "text": text})
    data["chunks"] = chunks
    OUT.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {len(chunks)} chunks from {len(seen)} pages")

if __name__ == "__main__": main()
