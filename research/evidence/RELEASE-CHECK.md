# Check the README against a release

1. Compare the features, screenshots, installer names and download links with the packaged app on each supported system.
2. Check every claim against its entry in the [evidence index](README.md). Match the population, denominator, timing scope and units. Keep results from simulated learners labelled as simulations.
3. Read the same sections of the [Korean](../../README.md), [English](../../README.en.md) and [Japanese](../../README.ja.md) pages, including image descriptions. Verify that the linked evidence and method are accessible.
4. Run `node --test ci/*.test.mjs` at the repository root. Inspect the rendered pages before publication.

Earlier scripts and reports in Git history describe the editions they accompanied.
