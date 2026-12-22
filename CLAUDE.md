# Paradash — notes for Claude

A GM dashboard for running TTRPG adventures from a PDF. Svelte 5 + Vite + TypeScript, built with Nix, deployed to GitHub Pages from `master`.

## Workflow after a change

1. Run the checks: `npm run check` (svelte-check, must be 0 errors and 0 warnings) and `npm test` (vitest). Try UI changes in a browser (`npm run build && npx vite preview`, then Playwright).
2. Commit in **thematic feature commits**: one commit per feature or fix, each building and passing the checks on its own, with a message that says what changed for the user and why. Don't lump unrelated changes together, and don't split one feature across commits.
3. Push the branch, **open a PR** to `master`, and **merge it once the `build` check passes**. The repo has no required checks, so GitHub's auto-merge is refused: wait for the `build` check run on the PR's head commit to succeed, then merge with `gh api -X PUT repos/Michal-Atlas/paradash/pulls/<n>/merge -f merge_method=merge -f sha=<head sha>`. If CI fails, fix the cause and push again; never skip or disable tests.

## Things to keep in mind

- **XML format compatibility.** The adventure format is documented in `docs/xml-format.md`. Any change to what is read or written must update that document and keep the rules there (old files keep loading; bump `version` only for incompatible changes). `tests/xml-format.test.ts` checks the documented examples.
- The Nix build (which runs the tests in CI) only sees the paths listed in the `fileset` in `flake.nix`: add any new top-level directory that the build or tests use there.
- If `package-lock.json` changes, update `npmDepsHash` in `flake.nix` (`nix shell nixpkgs#prefetch-npm-deps -c prefetch-npm-deps package-lock.json`).
- Edit mode vs play mode: editing controls must only appear in edit mode (`app.editing`).
