# ReproLock browser comparison

Run `node scripts/export-browser-demo.mjs` and serve `dist/browser-demo` with a static server. The website uses `/demos/reprolock/`. Select 1, 3 or 5 attempts per version and run the comparison, or start and interrupt either version manually. Every attempt resets the built-in sample, starts analysis, interrupts it and checks the busy flag, sample input and visible ready message.

The browser run has case ID `browser-interruption`. Its JSON includes the source tag, requested attempts per version, run state, differential result and each observed check. A cancelled run may contain completed attempts and has a null differential. The [Safe Unfollow #163 local demo](../../../docs/demo.md) and [DrawDB #687 case study](https://alvenx.com/notes/engineering/verified-browser-regression) have their own test inputs and evidence.

The fixture and outcome observer live in `fixture.js`. `browser.js` owns the native controls, progress, cancellation and export. The export script reuses the checked-in brand geometry, control appearance, wordmark and licensed fonts. `browser.css` integrates the shared material with this page's native layout.

Fresh visits open in English regardless of browser locale. An explicit language selection uses the AlvenX locale preference and preserves the current query, fragment and results while switching. Reloading starts a fresh comparison in the requested language. If the fixture cannot load, the page offers a reload action.

Use `node scripts/export-browser-demo.mjs <output> /demos/shared` on the website to load the same canonical header transmission, directional controls, wordmark and fonts shared by the other demos. The default standalone export carries enough of those assets to run on a local static server.
