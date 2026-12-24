# Paradash

A GM dashboard for running **Paranoia** (and other TTRPG) adventures, in the browser.

- Load the adventure's **PDF** (scans work as they are, no OCR). The built-in sample adventure comes with its own small PDF.
- **Edit and play mode.** The switch at the top (▶ Play / ✎ Edit) applies to everything. In edit mode you draw boxes and edit chapters and entities. In play mode every editing control is hidden, so only the adventure is left. The mode is remembered.
- **Entities** are characters, quotes, items, places, events and other things. You create them by hand. An entity holds no text of its own: it is a name, a type, a Paranoia clearance, the chapters it's in play during, and one or more **boxes** on the PDF.
- **Boxes.** Drag on a PDF page to draw a box, then choose **New entity**, **Add to entity…** or **Chapter location…**. Hold **Shift** while dragging to add the box straight to the entity you last added a box to (or the one marked with *Shift+drag adds here* in its editor). Information spread around a page, or across pages, goes into several boxes. The entity's preview shows them one after another, in an order you can change in the editor.
- **Turned boxes.** If the text inside a box is sideways or tilted, turn it when you draw the box (⟲/⟳ in the popup), or later in the entity editor: ⟲/⟳ turn by 90°, and the degree field takes any angle to straighten slightly tilted scans. Previews show the box turned; the box on the page stays as drawn.
- Hover an entity's name (in the lists, or on its tag next to a box on the page) to see its boxes in a card. Click a box to jump to it in the PDF. Or use **⛶** (top-left of a box when you hover it) to show the box full screen without moving the PDF; ‹ › or the arrow keys step through the other boxes, Esc closes.
- **Layout.** The chapter list, the PDF and the entities/play panel are separate panes. Drag the dividers between them to resize, or hide any of them with the buttons at the top. The layout is remembered, and the PDF keeps your place when its pane is resized or zoomed. The page box (🗎) in the PDF toolbar shows the current page; type a number to go there.
- **Chapters and subchapters.** Draw a box around a heading and choose **Chapter location…** to tie a chapter to its place in the document. Double-click a chapter to jump there. The Play tab shows the chapter's location box and the boxes of every entity in play.
- **Entity order.** Entities are listed in the order you arrange them, in the Entities tab and in Play. In edit mode, drag one by its ⠿ handle to move it; **A–Z** sorts them all by name once. The order is saved with the adventure.
- **Entities in chapters.** Entities come into play with the chapters they're assigned to. Pinned entities are always shown. A PDF's outline can be imported as the chapter tree. In edit mode, drag a chapter by its ⠿ handle onto another to make it a subchapter, or onto the top or bottom edge of a row to move it there. ⌖ then a box drawn on the PDF marks where a chapter is; ⌀ removes it.
- **Look.** A plain, minimal style: near-black and soft white with one accent colour, a serif text face and thin grey lines. It follows the system's light or dark setting. The accent tint can be picked from the security clearances (IR R O Y G B I V U) in the ⋯ menu.
- Your work autosaves to the browser (IndexedDB, which also keeps the PDF). Use **Export** to download a `.paradash.xml` file and **Open** to load one. You can also edit the XML directly in the XML tab.
- **Several adventures.** Every adventure you open, create or load from the sample is kept in the browser. The ▾ menu next to the title lists them with when each was last edited and which PDF it uses; pick one to switch to it (each PDF remembers where it was scrolled to), or ✕ to delete it. Adventures can share a PDF or use different ones. Each tab can have a different adventure open.
- **Undo.** ↶ and ↷ in the header (or Ctrl+Z and Ctrl+Shift+Z outside text fields) undo and redo changes, separately for each adventure. The history is kept in the browser, so it survives reloads, and it is shared by all tabs: Undo takes back the latest change made in any of them. Each adventure has a UUID that stays in its exported XML: opening a file of an adventure that is already saved replaces it, and Undo brings back what was there.
- **Several tabs.** The adventure can be open in several tabs at once. Before saving, a tab reads what is stored and merges in what other tabs saved, per chapter and entity field, and every tab shows the merged result straight away. If two tabs changed the same thing, the most recent edit wins and a notice says what was overwritten.

## Adventure format

```xml
<adventure version="2" title="…">
  <source name="adventure.pdf" sha256="…"/>
  <chapters>
    <chapter id="act2" title="Act 2" page="12">
      <anchor page="12" rects="0.07,0.3,0.4,0.03"/>
      <chapter id="act2a" title="Sub-chapter"/>
    </chapter>
  </chapters>
  <entities>
    <entity id="randalf" type="character" name="Randalf-R-ALF-1" clearance="R" chapters="act2" pinned="true">
      <anchor page="12" rects="0.07,0.4,0.4,0.1"/>
      <anchor page="13" rects="0.9,0.3,0.05,0.4" rotate="-90"/>
    </entity>
  </entities>
  <session current="act2"/>
</adventure>
```

The full format, with the rules for keeping it compatible, is documented in [docs/xml-format.md](docs/xml-format.md). The exported XML does not include the PDF itself; it is matched by its SHA-256 hash. If you open an adventure in a browser that doesn't have the PDF yet, you are asked to attach it.

## Development

```sh
nix develop          # or any Node 22
npm install
npm run dev          # http://localhost:5173/paradash/
npm test             # vitest
npm run check        # svelte-check
nix build            # static site in ./result (runs tests too)
```

If you change `package-lock.json`, update `npmDepsHash` in `flake.nix`. The quickest way is to set it to `pkgs.lib.fakeHash`, run `nix build`, and copy the hash from the error message.

## Deployment

On every push to `master` (or `main`), `.github/workflows/pages.yml` builds the site with Nix and deploys it to GitHub Pages. It uses the Determinate Systems Nix installer. Dependencies are fetched from cache.nixos.org, so no extra cache is used. To turn deployment on, go to **Settings → Pages** in the repository and set **Source** to **GitHub Actions**.
