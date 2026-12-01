# ReproLock browser comparison

Run `node scripts/export-browser-demo.mjs` and serve `dist/browser-demo` with a static server. The website uses `/demos/reprolock/`. The built-in fixture can be operated manually or exercised repeatedly. Every attempt resets its own DOM, starts analysis, interrupts it and independently checks the busy flag, input availability and visible ready cue. Exported JSON records the current attempts and measured outcomes.

The browser edition uses two small synthetic states. The [local Playwright demo](../../../docs/demo.md) runs the complete original target configuration and evidence pipeline. The website edition uses fixed browser fixtures and needs no target, server execution, upload or account.

The fixture and outcome observer live in `fixture.js`. `browser.js` owns the native controls, progress, cancellation and export. The export script reuses the checked-in brand geometry, control appearance, wordmark and licensed fonts. `browser.css` integrates the shared material with this page's native layout.

Use `node scripts/export-browser-demo.mjs <output> /demos/shared` on the website to load the same canonical header transmission, directional controls, wordmark and fonts shared by the other demos. The default standalone export carries enough of those assets to run on a local static server.
