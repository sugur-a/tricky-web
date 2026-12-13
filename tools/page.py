"""Wraps page bodies in the shared head. Run: python3 tools/page.py"""
import pathlib

HEAD = '''<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#0b0c0e">
{robots}{ads}
<link rel="icon" href="/assets/img/icon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/site.css">
{css}</head>
<body data-page="{page}">
<main>
{body}
</main>
<script src="/assets/js/site.js"></script>
{js}</body>
</html>
'''

ADSENSE = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9111246478926109" crossorigin="anonymous"></script>\n'

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'tools' / 'pages'

for src in sorted(SRC.glob('*.html')):
    text = src.read_text()
    meta, body = text.split('\n---\n', 1)
    fields = dict(line.split(': ', 1) for line in meta.strip().splitlines())
    css = ''.join(f'<link rel="stylesheet" href="/assets/css/{c}.css">\n' for c in fields.get('css', '').split() if c)
    js = ''.join(f'<script src="/assets/js/{j}.js"></script>\n' for j in fields.get('js', '').split() if j)
    robots = '<meta name="robots" content="noindex">' if fields.get('noindex') else ''
    ads = '' if fields.get('noads') else ADSENSE
    out = HEAD.format(robots=robots, ads=ads, title=fields['title'], desc=fields['desc'], page=fields['page'], css=css, js=js, body=body.strip())
    dest = ROOT / fields['path']
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(out)
    print('wrote', fields['path'])
