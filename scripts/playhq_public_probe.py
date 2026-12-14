"""One-off public connectivity probe, not a scraper or scheduled sync."""
import json
import urllib.request
import urllib.error
import urllib.robotparser
from html.parser import HTMLParser

ORIGIN = "https://www.playhq.com"
URL = ORIGIN + "/cricket-australia/org/new-south-wales/national-cricket-inclusion-championships-summer-202627/ncic-blind-and-low-vision-mixed/88e25a20"
AGENT = "BoundaryACT-ConnectivityCheck/0.1"
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None
opener = urllib.request.build_opener(NoRedirect())
def get(url):
    try:
        with opener.open(urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "text/html,text/plain"}), timeout=20) as r:
            return r.status, r.headers.get("Content-Type", ""), r.read(2_000_000).decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        return exc.code, "", ""
    except OSError as exc:
        print(json.dumps({"network_error": str(exc)}))
        return None, "", ""

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.suppressed = 0
        self.visible = []
        self.scripts = 0
    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.suppressed += 1
        if tag == "script":
            self.scripts += 1
    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.suppressed:
            self.suppressed -= 1
    def handle_data(self, data):
        if not self.suppressed:
            self.visible.append(data)

status, mime, robots = get(ORIGIN + "/robots.txt")
print(json.dumps({"robots_http": status}))
if status != 200 or "text/plain" not in mime:
    print("Robots policy unavailable; stop. No competition request made.")
    raise SystemExit(0)
rp = urllib.robotparser.RobotFileParser()
rp.parse(robots.splitlines())
if not rp.can_fetch(AGENT, URL):
    print("Robots policy disallows competition path; stop.")
    raise SystemExit(0)
print("Robots allows this path; this is not permission for ongoing reuse.")
status, mime, body = get(URL)
print(json.dumps({"competition_http": status, "content_type": mime, "response_chars": len(body)}))
if status != 200 or "text/html" not in mime:
    print("No accessible public HTML. Stop; no retries, redirects or bypass.")
    raise SystemExit(0)
p = Page()
p.feed(body)
visible = " ".join(p.visible).casefold()
print(json.dumps({"script_tags": p.scripts, "mentions_act": "act" in visible.split(), "mentions_ncic": "ncic" in visible, "mentions_fixture": "fixture" in visible, "mentions_score": "score" in visible, "visible_chars": len(visible)}))
print("Only connectivity metadata recorded; no raw HTML, personal data or fixtures stored.")
