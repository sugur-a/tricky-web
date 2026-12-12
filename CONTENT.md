# Adding content

Everything on the site comes from the files in `data/`. Edit them on GitHub (open the file, click the pencil, then "Commit changes") and the site updates by itself a minute later.

## Lineups: `data/lineups.json`

It's a list. Each lineup looks like this:

```json
{
  "id": "sova-haven-a-long-recon",
  "agent": "Sova",
  "ability": "Recon Bolt",
  "type": "Lineup",
  "map": "Haven",
  "side": "Attack",
  "title": "From A Long to A Site",
  "stand": [0.58, 0.18],
  "land": [0.40, 0.17],
  "steps": ["Back corner of A Long, against the box", "Top of the antenna", "Lands on A site back wall"],
  "throw": "Throw",
  "charge": "2 bars · 1 bounce",
  "clip": "https://youtu.be/xxxxxxxxxxx",
  "images": { "stand": "/clips/sova-haven-a-long-stand.webp", "aim": "", "land": "" },
  "by": "sugura",
  "added": "2026-12-19"
}
```

- `id`: any unique name with dashes, used in the link
- `type`: `Lineup`, `Setup`, `One-way` or `Spot`
- `side`: `Attack` or `Defense`
- `ability`: spelt exactly like in game
- `stand` and `land`: where on the minimap, from 0 to 1 (left to right, top to bottom). Easiest way: send Claude a screenshot of the minimap with the spot marked.
- `clip`: a YouTube link, or a video file you put in a `clips` folder (keep files small, under 10 MB)
- `images`, `throw`, `charge`, `by`: optional

Put a comma between lineups, and none after the last one.

## Tier list: `data/meta.json`

- `patch`: e.g. `"12.01"`
- `take`: your one-line take on the patch, shown at the top
- `pool`: maps in rotation, used by the daily quiz
- `changes`: patch notes, each like `{ "group": "Iso", "tag": "Buff", "text": "Shield lasts longer" }`
- `tiers`: one entry per agent. `tier` is now, `last` is last patch (that makes the arrows), `maps` are their best maps, `why` is your reason
