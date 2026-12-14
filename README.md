# tricky.gg

The Tricky website. Plain HTML, CSS and JavaScript, hosted on Cloudflare Pages. There's no build step: Cloudflare serves the files as they are.

## Folders

- `index.html`, `lineups/`, `patch/` and so on: one folder per page
- `assets/css`, `assets/js`: styles and scripts for each page
- `assets/img`: agent, ability and map pictures
- `data/`: the content (lineups, patch notes, game data)
- `tools/`: `pages/` holds the page bodies and `page.py` wraps them in the shared header. Run `python3 tools/page.py` after editing anything in `tools/pages`.

See `CONTENT.md` for how to add lineups and update the patch notes.
