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
    css += "\n" + read("ux-lab/themes.css")
    # Keep a large embedded URL out of declarations with var() substitution.
    css = edit(css, 'background: url("cards.png") var(--col) var(--row) / 300% 300% no-repeat;',
               'background: url("cards.png") 0 0 / 300% 300% no-repeat; background-position:var(--col) var(--row);')
    for filename, ext in [('cards.png', 'png'), ('march.png', 'png'), ('cataclysm.svg', 'svg+xml')]:
        encoded = base64.b64encode((game / filename).read_bytes()).decode()
        css = css.replace(f'url("{filename}")', f'url("data:image/{ext};base64,{encoded}")')
    scripts = []
    for path in re.findall(r'<script src="([^"]+.js)\?', doc):
        script = read(path)
        if path == "game.js":
            anchor = '  if (!opponent) {\n    const key = new URLSearchParams'
            script = edit(script, anchor, read("ux-lab/lab.js") + "\n" + anchor)
            script = edit(script, '    opponent?.render();', '    updateLab();\n    opponent?.render();')
            script = script.replace('"chess.', '"ux-review.chess.')
        if path == "game-board.js":
            script = edit(script, '  const grass = [', '  const grassDefault = [')
            script = edit(script, '    const colorIndex =', '''    const grass = ({
      atlas: ["#b6b989","#c3c39b","#babe91","#aab48a","#babe91","#b1b887"],
      pulse: ["#557b9b","#4e719a","#526d95","#537499","#4c7299","#5279a4"]
    })[document.body.dataset.theme] || grassDefault;
    const colorIndex =''')
            for color, alt, dark in zip(
                ['385978','304b69','1c3656','101a30','10243ed4'],
                ['899ca1','637e89','385466','304049','1b3645bd'],
                ['293956','1d2849','111a38','0e152c','10172dda']):
                script = script.replace('"#'+color+'"', '({atlas:"#'+alt+'",pulse:"#'+dark+'"})[document.body.dataset.theme] || "#'+color+'"')
        scripts.append('<script>\n'+script.replace('</script>',r'<\/script>')+'\n</script>')
    doc = re.sub(r'  <(link rel="stylesheet"|script src=).*?\n','',doc)
    doc = edit(doc, "</head>", "<style>\n"+css+"\n</style></head>")
    doc = edit(doc, "<body>", '<body data-theme="focus">'+read("ux-lab/bar.html"))
    doc = edit(doc, "</body>", "\n".join(scripts)+"\n</body>")
    return doc.replace("ChessGame · Ознакомительная партия","ChessGame · Три варианта интерфейса")

if __name__ == "__main__":
    Path(sys.argv[1]).write_text(bundle(), encoding="utf-8")
