# AlvenX brand contract

ReproLock consumes the owner-approved AlvenX brand revision **2026-08-24.1** and interface
revision **2026-08-25.2**. The canonical sources remain in `AlvenX/foundation/brand`:
`brand-tokens.json`, `assets/README.md`, `interface/alvenx-ui.css`, `interface/README.md` and
`INTERFACE_DESIGN_SYSTEM.md`. Read these and the parent `AGENTS.md` before changing a visual surface.

The wordmark also uses approved canvas-alignment revision **2026-09-04.1**. Only the master
translation changed to center its artwork; paths, colors, scale and the 330×100 canvas are unchanged.

`docs/assets/provenance.json` records source paths and SHA-256 of the exact controlled copies.
It is an inventory, not a second token source. Runtime, standalone export and CI use only the
committed copies. Instrument Sans and its SIL Open Font License are included; public attribution
and brand-use boundaries are in [Third-Party Notices](../THIRD_PARTY_NOTICES.md) and
[Trademarks](../TRADEMARKS.md). The README uses the subtitle-free 330×100 master, centered at
320px, followed by `<br>` and the separate `<sub>FUNCTIONAL REGRESSION EVIDENCE</sub>` line before
the H1. The Demo reuses that SVG at 160px inside `.ax-product-header`.

Chinese typography revision **2026-10-13.1** uses MiSans after Instrument Sans in the
interface stack. Exact official fonts, portable CSS, license and provenance live in
`docs/assets/fonts/misans/`; the Demo serves them from `/assets/fonts/misans/`.
Code uses the canonical `--ax-font-mono`: explicit Latin monospace faces, then
MiSans for Chinese glyphs, then the generic monospace fallback. Its existing size
and line height remain unchanged.
`brand:verify` checks every font hash and the standalone source-package smoke checks
their inclusion. These immutable upstream resources are excluded from formatting;
code and other monospace views keep their existing family.

Header activation follows home-navigation revision **2026-09-04.1**: wrap the wordmark in a
native `type="button"` with `data-alvenx-home` and the accessible name `AlvenX — Back to top`.
Use the canonical CSS reset/focus rules. Pointer, Enter and Space return the current document
to its true top; activation at the top is a no-op. Preserve the complete URL/history, current
view, results and running work. Reduced motion scrolls immediately; other activation is smooth.
The implementation lives in `src/demo/public/index.html` and `app.js`; the real-browser
regression lives in `tests/playwright/demo.spec.ts`.

The shared CSS controls the static four-layer background, typography, glass surfaces and header
geometry. Product CSS may arrange the case/run workflow and add visible focus/reduced-motion
behavior; it must not override approved header values or redraw the logo.

The product interface is English, consistent with the other AlvenX Demos. Keep document language,
accessible labels, controls, status/error messages, setup instructions and current screenshots
consistent. Historical reports and earlier screenshots remain original evidence, not translation inputs.

Run `pnpm brand:verify` and `pnpm check` in a standalone checkout. In AlvenX also run
`python foundation/brand/validate_brand.py` and `python operations/tools/validate_workspace.py`.
Check actual asset/font loading and browser layout at 390, 900 and 1440px, compare computed desktop
header styles against an accepted Studio, and inspect GitHub's actual README rendering.

The parent AlvenX workspace already registers ReproLock's controlled assets. Parent validation
commands are maintainer checks; a standalone contributor needs only the committed assets and
`pnpm brand:verify`. Later cross-project changes update the current parent tokens, release manifest
and validator directly. The parent contract and this repository's standalone check govern the
current header.
