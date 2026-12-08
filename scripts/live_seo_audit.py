#!/usr/bin/env python3
"""Read-only live SEO diagnostic for Staurus Foods.
Does not alter hosting, DNS, GitHub settings, Search Console or indexing.
"""
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

SITE = "https://staurusfoods.com"
TIMEOUT = 16
MAX_BYTES = 1_000_000
HEADERS = {"User-Agent": "StaurusFoods-SEO-Diagnostic/1.0 (+https://staurusfoods.com/)"}

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.canonicals = []
        self.robots = []
        self.title = ""
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "title":
            self.in_title = True
        if tag == "link" and attrs.get("rel", "").lower() == "canonical":
            self.canonicals.append(attrs.get("href", ""))
        if tag == "meta" and attrs.get("name", "").lower() == "robots":
            self.robots.append(attrs.get("content", ""))

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data

def request(url):
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as response:
            body = response.read(MAX_BYTES + 1)
            if len(body) > MAX_BYTES:
                return {"url": url, "error": "body exceeded size limit"}
            return {
                "url": url, "status": response.status, "final_url": response.url,
                "content_type": response.headers.get("Content-Type", ""),
                "x_robots_tag": response.headers.get("X-Robots-Tag", ""),
                "body": body
            }
    except urllib.error.HTTPError as exc:
        return {"url": url, "status": exc.code, "final_url": exc.url, "error": "HTTP error"}
    except Exception as exc:
        return {"url": url, "error": type(exc).__name__}

def main():
    report = {"site": SITE, "redirects": [], "pages": [], "errors": [], "notes": []}
    home = SITE + "/"
    for url in ["http://staurusfoods.com/", "http://www.staurusfoods.com/", "https://www.staurusfoods.com/", home]:
        data = request(url)
        report["redirects"].append({k:v for k,v in data.items() if k != "body"})
        if data.get("status") != 200 or data.get("final_url") != home:
            report["errors"].append("Homepage route did not end at canonical HTTPS home: " + url)
    robots = request(SITE + "/robots.txt")
    report["robots"] = {k:v for k,v in robots.items() if k != "body"}
    robots_text = robots.get("body", b"").decode("utf-8", "replace")
    if robots.get("status") != 200 or "Disallow: /" in robots_text or ("Sitemap: " + SITE + "/sitemap.xml") not in robots_text:
        report["errors"].append("robots.txt does not expose public sitemap and crawl permission")
    sitemap = request(SITE + "/sitemap.xml")
    report["sitemap"] = {k:v for k,v in sitemap.items() if k != "body"}
    urls = []
    if sitemap.get("status") == 200:
        try:
            root = ET.fromstring(sitemap.get("body", b""))
            ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
            urls = [el.text.strip() for el in root.findall(".//sm:loc", ns) if el.text]
        except (ET.ParseError, ValueError):
            report["errors"].append("sitemap is not valid XML")
    else:
        report["errors"].append("sitemap does not return HTTP 200")
    report["sitemap_urls"] = urls
    if len(urls) != 16:
        report["errors"].append("Expected 16 sitemap URLs, got " + str(len(urls)))
    for url in urls:
        if not url.startswith(SITE + "/"):
            report["errors"].append("Sitemap URL uses noncanonical host: " + url)
            continue
        data = request(url)
        item = {k:v for k,v in data.items() if k != "body"}
        if data.get("status") != 200 or data.get("final_url") != url:
            report["errors"].append("Indexable sitemap page is not HTTP 200 at exact URL: " + url)
        if data.get("body") and "text/html" in data.get("content_type", ""):
            parser = PageParser()
            parser.feed(data["body"].decode("utf-8", "replace"))
            item.update({"title": parser.title.strip(), "canonical": parser.canonicals, "robots": parser.robots})
            if parser.canonicals != [url]:
                report["errors"].append("Canonical mismatch: " + url)
            if any("noindex" in value.lower() for value in parser.robots) or "noindex" in data.get("x_robots_tag", "").lower():
                report["errors"].append("noindex detected: " + url)
            if not parser.title.strip():
                report["errors"].append("Missing page title: " + url)
        report["pages"].append(item)
    report["notes"].append("A successful server crawl does not guarantee Google indexing or AI search inclusion.")
    report["notes"].append("Check the exact Search Console crawled-not-indexed URL separately.")
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 1 if report["errors"] else 0

if __name__ == "__main__":
    sys.exit(main())
