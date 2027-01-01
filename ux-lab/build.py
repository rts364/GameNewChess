"""Build the standalone review copy from this checkout, without editing the game."""
import base64
import re
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
game = here.parent

def edit(src, anchor, updated):
    if src.count(anchor) != 1:
        raise ValueError(f"Check integration point in game sources: {anchor}")
    return src.replace(anchor, updated)

def read(name):
    return (game / name).read_text(encoding="utf-8")

def bundle():
    doc = read("index.html")
    css = "\n".join(read(name) for name in re.findall(r'href="([^"]+.css)\?', doc))
    # Keep a large embedded URL out of declarations with var() substitution.
    css = edit(css, 'background: url("cards.png") var(--col) var(--row) / 300% 300% no-repeat;',
               'background: url("cards.png") 0 0 / 300% 300% no-repeat; background-position:var(--col) var(--row);')
    for filename, ext in [('cards.png', 'png'), ('march.png', 'png'), ('cataclysm.svg', 'svg+xml')]:
        encoded = base64.b64encode((game / filename).read_bytes()).decode()
        css = css.replace(f'url("{filename}")', f'url("data:image/{ext};base64,{encoded}")')
    scripts = []
    for path in re.findall(r'<script src="([^"]+.js)\?', doc):
        script = read(path)
        # Keep the downloaded edition's preferences separate on shared origins.
        if path == "game.js":
            script = script.replace('"chess.', '"atlas.chess.')
        scripts.append('<script>\n'+script.replace('</script>',r'<\/script>')+'\n</script>')
    doc = re.sub(r'  <(link rel="stylesheet"|script src=).*?\n','',doc)
    doc = edit(doc, "</head>", "<style>\n"+css+"\n</style></head>")
    doc = edit(doc, "</body>", "\n".join(scripts)+"\n</body>")
    return doc

if __name__ == "__main__":
    Path(sys.argv[1]).write_text(bundle(), encoding="utf-8")
