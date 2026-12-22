# Moonlight Time Exchange

The landing page of the **Moonlight Time Exchange**, the time bank of the Solidarity Economies Lab at transmediale 2027.

**Live:** https://yunglong28.github.io/moonlight-time-exchange/

## What is in this folder

```
moonlight-time-exchange/
├── index.html              the page: all texts, dates and names are here
├── css/
│   └── style.css           fonts, colours, links
├── js/
│   └── moonlight-orbit.js  the turning orbit in the hero (WebGL)
└── assets/
    ├── fonts/              MTE Moonlight, Solid and Contour
    ├── images/             wordmark, still of the orbit, member orbit
    ├── orbit/              orbit-field.png, the texture the animation reads
    └── posters/            the 17 posters (640 × 800 JPG)
```

## How the code is organised

- **`index.html`**: semantic HTML (`header`, `main`, one `section` per part, `time` for dates, `dl` for the card fields), no inline styles. Classes follow a block / element pattern: `.programme__item`, `.member-card__stamp`.
- **`css/style.css`**: design tokens first (colours, type scale, spacing as CSS custom properties), then base, layout and one block per section. Sizes scale with `clamp()` between phone and desktop; focus states and reduced motion are handled.
- **`js/moonlight-orbit.js`**: an ES module with no dependencies. Parameters at the top, the three shader passes (ink, blur, lines) as named strings, then the renderer and the playback (pauses off screen and in background tabs, respects reduced motion, falls back to the still image without WebGL2).

## How to change things

Open `index.html` in a text editor. Each section starts with a comment in capitals (`HEADER`, `HERO`, `TRANSMEDIALE 2027`, `HOW IT WORKS`, `MEMBERSHIP`, `POSTERS`, `THE LAB`), so search for the name of the section.

| To change | Where |
|---|---|
| The intro line and the placeholder texts | `HERO`, `HOW IT WORKS`, `MEMBERSHIP`, `THE LAB` (they are still lorem ipsum) |
| A date, time or room of the programme | `TRANSMEDIALE 2027`: one `<li>` per activation |
| Participants and leads | `THE LAB`: one `<li>` per person |
| A poster | put the JPG in `assets/posters/` and change its `<img>` in `POSTERS` |
| Colours or fonts | `css/style.css` |

MTE Moonlight has capitals only: titles set in it are shown in capitals automatically.

## Preview on your computer

The orbit loads its texture from a file, so open the page through a small local server, not by double-clicking:

```bash
cd ~/Documents/GitHub/moonlight-time-exchange
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Publish

GitHub Pages serves the `main` branch. Every push goes online in a minute or two:

```bash
git add -A
git commit -m "What changed"
git push
```

## Credits

Visual identity, typeface and posters: Moonlight Time Exchange, made with the [moonlight-atelier](https://github.com/yunglong28/moonlight-atelier). Text typeface: IBM Plex Sans (SIL Open Font License), loaded from Google Fonts.
