"""Package public ABS release assets for the repository's temporary Pages site."""

import json
from pathlib import Path
import re
import shutil
import sys


BASE = "/animal-battle-stats"
PUBLIC_ROUTES = {
    "about", "compare", "credits", "games", "powerscaling", "privacy",
    "rankings", "roblox", "shows", "social", "stats", "terms", "tier-list",
}
OFFLINE_ROUTES = {
    "admin", "collection", "community", "forgot-password", "login", "profile",
    "reset-password", "rewards", "signup", "tournament", "vote",
}
ASSET_ROOTS = {"_astro", "data", "images", "animal_stats.json", "version.json"}
TEXT_ASSETS = {".css", ".js", ".json", ".svg"}


def rewrite(text, roots, replace):
    alternatives = "|".join(re.escape(root) for root in sorted(roots))
    prefix = r"(?<![\w:/%.\\-])/"
    suffix = r"(?=$|[/#?&\s\"')>,;\]}]|" + chr(96) + r")"
    return re.sub(prefix + f"({alternatives})" + suffix, replace, text)


def rebase(text):
    return rewrite(text, PUBLIC_ROUTES | ASSET_ROOTS, lambda match: BASE + match[0])


def rewrite_html(text):
    text = rebase(text)
    text = re.sub(r'\bhref=(["\'])/\1', f'href="{BASE}/"', text)
    text = re.sub(r'<link\b[^>]+href=["\']/(?:manifest\.json|llms\.txt)[^>]*>', "", text, flags=re.I)
    offline_routes = "|".join(re.escape(route) for route in sorted(OFFLINE_ROUTES))
    text = re.sub(
        rf"""href=["']/({offline_routes})(?:[/?#][^"']*)?["']""",
        f'href="{BASE}/offline/"',
        text,
    )
    text = re.sub(
        r"<head(\s[^>]*)?>",
        lambda match: match[0] + HEAD,
        text,
        count=1,
        flags=re.I,
    )
    return re.sub(
        r"<body(\s[^>]*)?>", lambda match: match[0] + NOTICE, text, count=1, flags=re.I
    )


HEAD = f"""
<meta name="robots" content="noindex,follow">
<meta http-equiv="Content-Security-Policy" content="connect-src 'self'; form-action 'none'; object-src 'none'">
<style>
.abs-readonly-notice {{background:#272117;color:#f7e8ba;padding:.55rem 1rem;text-align:center;font:600 .875rem/1.35 system-ui}}
.abs-readonly-notice a {{color:inherit;text-decoration:underline}}
.vote-bar,.c-votes,[data-col="votes"],[data-vote],[data-player-chip] {{display:none!important}}
</style>
<script>
(() => {{
  const request = window.fetch.bind(window);
  window.fetch = (input, options) => {{
    const value = input instanceof Request ? input.url : input;
    const path = new URL(value, location.href).pathname;
    if (path.startsWith('/api/') || path.startsWith('{BASE}/api/')) {{
      return Promise.resolve(new Response('{{"success":false,"error":"Read-only catalogue"}}',
        {{ status: 503, headers: {{'Content-Type':'application/json'}} }}));
    }}
    return request(input, options);
  }};
}})();
</script>
"""
NOTICE = f"""
<div class="abs-readonly-notice" role="note">Temporary read-only site.
  <a href="{BASE}/stats/">Browse animal stats</a>. Login, voting, and community are offline.
</div>
"""
OFFLINE_PAGE = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Read-only catalogue | Animal Battle Stats</title>
<style>body{{margin:0;padding:5rem 1.5rem;background:#141414;color:#f2f0ea;font:1rem/1.5 system-ui}}
main{{max-width:34rem;margin:auto}}a{{color:#eec75b}}</style></head>
<body><main><h1>Read-only catalogue</h1>
<p>Login, voting, and community are temporarily unavailable. Animal profiles and rankings are available below.</p>
<p><a href="{BASE}/stats/">Browse animal stats</a> · <a href="{BASE}/">Home</a></p></main></body></html>
"""


def package(source, destination):
    if not (source / "stats.html").is_file() or (source / "api").exists():
        raise RuntimeError("Expected the build's public static output")
    destination.mkdir()
    for origin in sorted(source.rglob("*")):
        if origin.is_symlink() or not origin.is_file():
            continue
        relative = origin.relative_to(source)
        root = relative.parts[0]
        if relative.suffix == ".html":
            if relative.name not in {"index.html", "404.html"} and root.removesuffix(".html") not in PUBLIC_ROUTES:
                continue
            if len(relative.parts) == 1 and relative.name in {"index.html", "404.html"}:
                target = destination / relative
            else:
                target = destination / relative.with_suffix("") / "index.html"
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(rewrite_html(origin.read_text(encoding="utf-8")), encoding="utf-8")
        elif root in ASSET_ROOTS:
            target = destination / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            if origin.suffix in TEXT_ASSETS:
                target.write_text(rebase(origin.read_text(encoding="utf-8")), encoding="utf-8")
            else:
                shutil.copyfile(origin, target)

    (destination / ".nojekyll").touch()
    (destination / "offline").mkdir()
    (destination / "offline" / "index.html").write_text(OFFLINE_PAGE, encoding="utf-8")
    (destination / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")
    release = json.loads((destination / "version.json").read_text(encoding="utf-8"))
    expected = len(list((source / "stats").glob("*.html")))
    copied = len(list((destination / "stats").glob("*/index.html")))
    if not expected or copied != expected:
        raise RuntimeError(f"Expected {expected} animal profiles, copied {copied}")
    print(f"Packaged v{release['version']} with {copied} animal profiles")


if __name__ == "__main__":
    package(Path(sys.argv[1]), Path(sys.argv[2]))
