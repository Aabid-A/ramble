# Directions for #29: main screen and How it works

Two options for the owner to pick from. Both use the same ramble, copy and
tokens (`src/styles/tokens.css`), so only the direction changes.

| | A. Orbit | B. Depth stack |
|---|---|---|
| Hologram | Segments peel off the ring as orbiting strands, each carrying its text and repo scores; at drafting they fly to their repo and outline a card | Each finished stage becomes a plane of particles; older planes recede, the front plane shows the current output (segments and scores) |
| Stage panel | Left rail, a 48px hairline column when collapsed, 264px when open; a single row under the header on phones | Drawer above the bottom bar, one line when collapsed, a 104px row of five stages when open |
| Review panel | Right column, 520px, beside the visual; a bottom sheet on phones | The visual shrinks to the top; the drafts take a centred three-column reading area |
| Display line | Bottom left, left-aligned | Centred under the visual |
| How it works | Stage list on the left, an abstract flow diagram, then a table of the worked example | Stages as tabs, text on the left, the worked example drawn as the diagram (words to repo sums) |

Sources: `axon` (particles on a signed-distance shape, gaze camera) and
`agent-wave` (film grain, masked line rise), as taken in `STYLE.md`'s Ramble section.

## Files in each option

- `01-idle`, `02-listening`, `03-split`, `04-review`, `05-how`: stills at 375 and 1280 px.
- `06-motion-frames.jpg`: six labeled frames from listening to the hologram and back.
- `motion.mp4`: the same, as a 6-second clip.
- `mockup.html`: the disposable mockup the stills came from. Open it from this
  folder with `?state=idle|listening|split|review|how`, or `?state=motion&p=0..6`.
  It is a Canvas 2D stand-in for the real WebGL scene, not production code.
  `shared/` holds what both pages load: the particle engine, the sample ramble and the base styles.

The build issue keeps the chosen folder and `shared/` as its reference and deletes the other option.
