# Directions for #29: main screen and How it works

The owner picked **A. Orbit** in #38. The build (#30) kept `a/` and `shared/` and deleted `b/`; the table below still describes both.

Two options for the owner to pick from. Both use the same ramble, copy and
tokens (`src/styles/tokens.css`), so only the direction changes.

| | A. Orbit | B. Depth stack |
|---|---|---|
| Hologram | Segments peel off the ring as orbiting strands, each carrying its text and repo scores; at drafting they fly to their repo and outline a card | Each finished stage becomes a plane of particles; older planes recede, the front plane shows the current output (segments and scores) |
| Stage panel | Left rail, a 48px hairline column when collapsed, the seven-stage list (264px) when open; a single row naming the current stage on phones | A handle in the bottom bar; open, a short seven-stage list above it (the three rows around the current stage on phones) |
| Review panel | Right column, 520px, beside the visual; a bottom sheet on phones | The visual shrinks to the top; the drafts stack in one centred 520px reading column |
| Display line | Bottom left, left-aligned | Centred under the visual |
| Update playing | The ring beside the update list in the right column; on phones a sheet over the lower screen, above the repo strip | The ring at its listening size with the display line under it, the update list in a column beside it; on phones the list under a small ring |
| How it works | Stage list on the left, the flow as five steps on one hairline, then a table of the worked example | Stage list on the left, text beside the worked example drawn as the diagram (words to repo sums) |
| Count, stats, repos | Count line in the header, repo strip and stats line in the footer | Count line and repo strip in the header, stats line in the footer |

Sources: `axon` (particles on a signed-distance shape, gaze camera) and
`agent-wave` (film grain, masked line rise), as taken in `STYLE.md`'s Ramble section.

## Files in each option

- `01-idle`, `02-listening`, `03-split`, `04-review`, `05-speaking` (the update playing, full list on screen, the item being read marked), `06-how`:
  stills at 375 and 1280 px.
- `07-motion-frames.jpg`: eight labeled frames, from idle through listening, the hologram, settling back
  and speaking the read-back.
- `motion.mp4`: the same, as a 7-second clip.
- `mockup.html`: the disposable mockup the stills came from. Open it from this
  folder with `?state=idle|listening|split|review|speaking|how`, or `?state=motion&p=0..7`.
  It is a Canvas 2D stand-in for the real WebGL scene, not production code.
  `shared/` holds what both pages load: the particle engine, the sample ramble and the base styles.

Both list the GLOSSARY's seven stages. Orange marks being heard only: it fades to ink when
listening stops, the hologram is ink, and the speaking ring is ink with waves running round it. In the
motion frames the review panel opens as the ring settles, so the read-back plays over the drafts. Phones stack the How it works stage list above the content and
show two of the five goal numbers on the stats line.

The build issue keeps the chosen folder and `shared/` as its reference and deletes the other option.
