#!/usr/bin/env python3
"""Build the Chonk app page with the user's data inside it. Standard library only.

  python3 scripts/export.py --data ~/chonk-data --out ~/chonk.html      # from a data folder (storage option B)
  python3 scripts/export.py --ledger ~/ledger.json --out ~/chonk.html   # from a ledger keyed by path (option C)

With no --out the page is written beside the data folder or the ledger. It is never written inside the skill folder:
the file holds the user's data and must not end up in a copy or a zip of the skill.

The result is one self-contained HTML file. It is a read-only snapshot: taps in it are not saved.
"""
import argparse, datetime, json, os, re, sys

def fail(msg):
    sys.stderr.write("chonk export: " + msg + "\n"); sys.exit(1)

def read_doc(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError) as e:
        fail("cannot read " + path + ": " + str(e))

def from_folder(folder):
    docs = {}
    cfg = os.path.join(folder, "config", "main.json")
    if os.path.exists(cfg):
        docs["config/main"] = read_doc(cfg)
    for col in ("days", "meals", "weights", "checkins"):
        d = os.path.join(folder, col)
        if os.path.isdir(d):
            for name in sorted(os.listdir(d)):
                if name.endswith(".json"):
                    docs[col + "/" + name[:-5]] = read_doc(os.path.join(d, name))
    return docs

def main():
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description="Build the Chonk app page with data embedded.")
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--data", help="data folder with config/, days/, meals/, weights/")
    src.add_argument("--ledger", help="JSON file: one object keyed by document path")
    ap.add_argument("--out", default=None, help="output file (default: chonk.html beside the data folder or the ledger)")
    ap.add_argument("--page", default=os.path.join(here, "..", "assets", "app", "index.html"), help="app page to fill")
    a = ap.parse_args()

    if a.data:
        folder = os.path.expanduser(a.data)
        if not os.path.isdir(folder): fail("no data folder at " + folder)
        docs = from_folder(folder)
    else:
        try: docs = json.load(open(os.path.expanduser(a.ledger), encoding="utf-8"))
        except (OSError, ValueError) as e: fail("cannot read the ledger: " + str(e))
        if not isinstance(docs, dict): fail("the ledger must be one JSON object keyed by path, for example \"meals/2026-01-05-1940-rice-bowl\"")
    if "config/main" not in docs: fail("no config/main found. Run the setup interview first.")
    # The page finds days, weights and meals documents by their date field. Fill it from the path where a document
    # lacks it: the whole id for days, weights and checkins, the start of the id for a meal.
    for path, doc in docs.items():
        m = re.match(r"^(days|weights|checkins)/(\d{4}-\d{2}-\d{2})$", path) or re.match(r"^(meals)/(\d{4}-\d{2}-\d{2})(?:-|$)", path)
        if m and isinstance(doc, dict) and not doc.get("date"):
            try: datetime.date.fromisoformat(m.group(2))
            except ValueError: continue
            docs[path] = dict({"date": m.group(2)}, **doc)

    page = open(a.page, encoding="utf-8").read()
    slot = '<script id="chonk-data" type="application/json"></script>'
    if slot not in page: fail("the app page has no data slot")
    payload = {"exportedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "docs": docs}
    blob = json.dumps(payload, ensure_ascii=False).replace("<", "\\u003c")
    src_path = os.path.abspath(os.path.expanduser(a.data or a.ledger))
    out = os.path.abspath(os.path.expanduser(a.out)) if a.out else os.path.join(os.path.dirname(src_path.rstrip(os.sep)), "chonk.html")
    skill = os.path.realpath(os.path.join(here, ".."))
    if os.path.commonpath([skill, os.path.realpath(out)]) == skill:
        fail("%s is inside the skill folder. Give --out a path outside it, for example ~/chonk.html" % out)
    open(out, "w", encoding="utf-8").write(page.replace(slot, '<script id="chonk-data" type="application/json">' + blob + "</script>"))
    print("Wrote %s with %d documents. Open it in a browser, or publish it as a private page." % (out, len(docs)))

if __name__ == "__main__":
    main()
