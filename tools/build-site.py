#!/usr/bin/env python3
"""Prepara la carpeta pública de danielo.click.

Uso:
  python3 tools/build-site.py --out DIR      copia los archivos públicos a DIR,
                                             genera un .md por cada .html y
                                             verifica las huellas de las skills.
  python3 tools/build-site.py --skills       reescribe los "digest" de
                                             .well-known/agent-skills/index.json
  python3 tools/build-site.py --check        solo verifica esas huellas.

Solo usa la biblioteca estándar (funciona con Python 3.9+). Lo ejecuta el
Dockerfile en cada despliegue, así que el Markdown sale siempre del mismo HTML
que se publica.
"""
import argparse
import hashlib
import json
import re
import shutil
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin

SITE = "https://danielo.click/"
ROOT = Path(__file__).resolve().parent.parent
SKILLS_INDEX = ROOT / ".well-known" / "agent-skills" / "index.json"

# Qué se publica. Todo lo demás (tools/, nginx/, Dockerfile, .git…) se queda fuera.
PUBLIC_EXT = {".html", ".css", ".js", ".png", ".jpg", ".jpeg", ".webp", ".svg",
              ".ico", ".mp4", ".woff2", ".txt", ".xml", ".json", ".md"}
PUBLIC_DIRS = ["assets", ".well-known"]

SKIP_TAGS = {"script", "style", "svg", "video", "audio", "noscript", "template",
             "form", "button", "select", "textarea", "input", "label", "iframe",
             "canvas", "picture", "img", "source", "head", "header"}
# Partes interactivas o decorativas que no aportan nada en texto.
SKIP_CLASSES = {"skip-link", "demo-stage", "tabs", "calendar-status",
                "journey-marker", "visually-hidden", "footer-wordmark",
                "round-links", "video-toggle", "back-link", "brand"}
BLOCK_TAGS = {"p", "div", "section", "article", "main", "header", "footer",
              "nav", "aside", "figure", "figcaption", "blockquote", "ul", "ol",
              "li", "details", "summary", "table", "tr", "h1", "h2", "h3",
              "h4", "h5", "h6", "dl", "dt", "dd"}
VOID_TAGS = {"br", "img", "input", "source", "meta", "link", "hr", "wbr"}


class MarkdownBuilder(HTMLParser):
    def __init__(self, page_url):
        super().__init__(convert_charrefs=True)
        self.page_url = page_url
        self.stack = []          # (tag, skipping)
        self.skip_depth = 0
        self.in_body = False
        self.blocks = []
        self.buf = []
        self.list_stack = []     # "ul" | "ol"
        self.li_prefix = None
        self.heading = None
        self.quote = 0
        self.link_href = None
        self.link_text_start = None
        self.table = None        # list of rows
        self.row = None
        self.cell = None
        self.title = ""
        self.description = ""
        self.in_title = False
        self.robots = ""

    # ---------- utilidades ----------
    def _flush(self):
        text = "".join(self.buf)
        self.buf = []
        text = re.sub(r"\s+", " ", text).strip()
        text = re.sub(r"\*\*\s*([^*]+?)\s*\*\*", r"**\1**", text)
        text = text.replace("****", "")
        text = re.sub(r"\s+([.,;:!?»)])", r"\1", text)
        text = re.sub(r"([«(¿¡])\s+", r"\1", text)
        if not text:
            return
        if self.heading and self.li_prefix is None:
            text = "#" * self.heading + " " + text.replace("*", "")
        elif self.li_prefix is not None:
            if self.heading:   # título dentro de un elemento de lista
                text = "**" + text.replace("*", "") + "**"
            indent = "  " * (len(self.list_stack) - 1)
            prefix = self.li_prefix
            if prefix == "1. " and re.match(r"^\[?\d+[.)]\s", text):
                prefix = "- "   # el texto ya trae su propio número
            text = indent + prefix + text
            # Párrafos siguientes dentro del mismo <li>: sangría de continuación.
            self.li_prefix = "   " if prefix in ("1. ", "   ") else "  "
        if self.quote:
            text = "> " + text
        self.blocks.append(text)

    def _classes(self, attrs):
        return set((dict(attrs).get("class") or "").split())

    # ---------- parser ----------
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "title":
            self.in_title = True
        if tag == "meta":
            if a.get("name") == "description":
                self.description = a.get("content", "")
            if a.get("name") == "robots":
                self.robots = a.get("content", "")
        if tag == "body":
            self.in_body = True
            return
        if tag in VOID_TAGS:
            if tag == "br" and not self.skip_depth:
                self.buf.append(" ")
            return
        skip = (self.skip_depth > 0 or tag in SKIP_TAGS
                or a.get("aria-hidden") == "true" or a.get("hidden") is not None
                or bool(self._classes(attrs) & SKIP_CLASSES))
        if skip:
            if not self.skip_depth and tag == "form" and self.in_body:
                self._flush()
                self.blocks.append("*(Formulario disponible en la versión web: "
                                   + self.page_url.split("#")[0] + ")*")
            self.skip_depth += 1
            self.stack.append((tag, True))
            return
        self.stack.append((tag, False))
        if not self.in_body:
            return
        if tag in BLOCK_TAGS:
            self._flush()
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self.heading = int(tag[1])
        elif tag == "summary":
            self.heading = 3
        elif tag in ("ul", "ol"):
            self.list_stack.append(tag)
        elif tag == "li":
            kind = self.list_stack[-1] if self.list_stack else "ul"
            self.li_prefix = "1. " if kind == "ol" else "- "
        elif tag == "blockquote":
            self.quote += 1
        elif tag in ("strong", "b"):
            self.buf.append(" **")
        elif tag == "a":
            href = a.get("href", "")
            if href and not href.startswith("javascript:"):
                self.link_href = urljoin(self.page_url, href)
                self.link_text_start = len(self.buf)
        elif tag == "table":
            self.table = []
        elif tag == "tr":
            self.row = []
        elif tag in ("td", "th"):
            self.cell = []

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        if tag in VOID_TAGS:
            return
        # Cierra hasta la etiqueta correspondiente (HTML tolerante).
        while self.stack:
            t, skipping = self.stack.pop()
            if skipping:
                self.skip_depth -= 1
            if t == tag:
                break
        else:
            return
        if self.skip_depth or not self.in_body:
            return
        if tag in ("strong", "b"):
            self.buf.append("** ")
        elif tag == "span":
            self.buf.append(" ")
        elif tag == "a" and self.link_href is not None:
            inner = "".join(self.buf[self.link_text_start:])
            label = re.sub(r"\s+", " ", inner).strip()
            del self.buf[self.link_text_start:]
            if label:
                self.buf.append(" [" + label.replace("*", "") + "](" + self.link_href + ") ")
            self.link_href = None
        elif tag in ("td", "th") and self.cell is not None and self.row is not None:
            self.row.append(re.sub(r"\s+", " ", "".join(self.cell)).strip().replace("|", "\\|"))
            self.cell = None
            self.buf = []
            return
        elif tag == "tr" and self.row is not None and self.table is not None:
            self.table.append(self.row)
            self.row = None
            return
        elif tag == "table" and self.table is not None:
            rows = [r for r in self.table if r]
            if rows:
                width = max(len(r) for r in rows)
                rows = [r + [""] * (width - len(r)) for r in rows]
                lines = ["| " + " | ".join(rows[0]) + " |",
                         "|" + "---|" * width]
                lines += ["| " + " | ".join(r) + " |" for r in rows[1:]]
                self.blocks.append("\n".join(lines))
            self.table = None
            self.buf = []
            return
        if tag in BLOCK_TAGS:
            self._flush()
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6", "summary"):
            self.heading = None
        elif tag in ("ul", "ol") and self.list_stack:
            self.list_stack.pop()
            self.li_prefix = None
        elif tag == "li":
            self.li_prefix = None
        elif tag == "blockquote":
            self.quote = max(0, self.quote - 1)

    def handle_data(self, data):
        if self.in_title:
            self.title += data
            return
        if self.skip_depth or not self.in_body:
            return
        if self.cell is not None:
            self.cell.append(data)
        else:
            self.buf.append(data)


def html_to_markdown(path: Path) -> str:
    page = "" if path.name == "index.html" else path.name
    url = SITE + page
    parser = MarkdownBuilder(url)
    parser.feed(path.read_text(encoding="utf-8"))
    parser._flush()
    front = ["---",
             "title: " + json.dumps(parser.title.strip(), ensure_ascii=False),
             "description: " + json.dumps(parser.description.strip(), ensure_ascii=False),
             "url: " + url,
             "lang: es",
             "---", ""]
    body = "\n\n".join(parser.blocks)
    body = re.sub(r"\n{3,}", "\n\n", body)
    return "\n".join(front) + body.strip() + "\n"


def sha256(path: Path) -> str:
    return "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest()


def skill_entries(base: Path):
    index = base / ".well-known" / "agent-skills" / "index.json"
    if not index.exists():
        return None, []
    data = json.loads(index.read_text(encoding="utf-8"))
    out = []
    for s in data.get("skills", []):
        url = s["url"]
        target = base / url.lstrip("/") if url.startswith("/") else index.parent / url
        out.append((s, target))
    return data, out


def check_skills(base: Path) -> bool:
    data, entries = skill_entries(base)
    if data is None:
        return True
    ok = data.get("$schema") == "https://schemas.agentskills.io/discovery/0.2.0/schema.json"
    if not ok:
        print("ERROR: $schema de index.json no es el de la v0.2.0", file=sys.stderr)
    for s, target in entries:
        name = s.get("name", "")
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", name) or len(name) > 64:
            print("ERROR: nombre de skill no válido: " + name, file=sys.stderr)
            ok = False
        if not target.exists():
            print("ERROR: no existe " + str(target), file=sys.stderr)
            ok = False
            continue
        real = sha256(target)
        if s.get("digest") != real:
            print("ERROR: digest de %s no coincide (%s != %s)" % (name, s.get("digest"), real), file=sys.stderr)
            ok = False
        fm = re.match(r"^---\n(.*?)\n---\n", target.read_text(encoding="utf-8"), re.S)
        if not fm or ("name: " + name) not in fm.group(1):
            print("ERROR: el frontmatter de %s no declara name: %s" % (target, name), file=sys.stderr)
            ok = False
    return ok


def write_skill_digests():
    data, entries = skill_entries(ROOT)
    if data is None:
        sys.exit("No hay index.json")
    for s, target in entries:
        s["digest"] = sha256(target)
    SKILLS_INDEX.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("index.json actualizado")


def build(out: Path):
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    for f in ROOT.iterdir():
        if f.is_file() and f.suffix.lower() in PUBLIC_EXT and not f.name.startswith("."):
            shutil.copy2(f, out / f.name)
    for d in PUBLIC_DIRS:
        if (ROOT / d).is_dir():
            shutil.copytree(ROOT / d, out / d)
    pages = sorted(out.glob("*.html"))
    for page in pages:
        page.with_suffix(".md").write_text(html_to_markdown(page), encoding="utf-8")
    if not check_skills(out):
        sys.exit(1)
    print("Listo: %d páginas convertidas a Markdown en %s" % (len(pages), out))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--out", type=Path)
    g.add_argument("--skills", action="store_true")
    g.add_argument("--check", action="store_true")
    args = ap.parse_args()
    if args.out:
        build(args.out)
    elif args.skills:
        write_skill_digests()
    else:
        sys.exit(0 if check_skills(ROOT) else 1)
