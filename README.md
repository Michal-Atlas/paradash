# Paradash

A GM dashboard for running **Paranoia** (and other TTRPG) adventures, in the browser.

- Load an adventure as a **PDF** (scans work as they are, no OCR) or as **pasted text**.
- **Entities** are characters, quotes, items, places, events and other things. You create them by hand. An entity holds no text of its own: it is a name, a type, a Paranoia clearance, the chapters it's in play during, and one or more **boxes** on the PDF.
- **Boxes.** Drag on a PDF page to draw a box, then choose **New entity**, **Add to entity…** or **Chapter location…**. Hold **Shift** while dragging to add the box straight to the entity you last added a box to (or the one marked with *Shift+drag adds here* in its editor). Information spread around a page, or across pages, goes into several boxes. The entity's preview shows them one after another, in an order you can change in the editor.
- **Turned boxes.** If the text inside a box is sideways or tilted, turn it when you draw the box (⟲/⟳ in the popup), or later in the entity editor: ⟲/⟳ turn by 90°, and the degree field takes any angle to straighten slightly tilted scans. Previews show the box turned; the box on the page stays as drawn.
- Hover an entity's name (in the lists, or on its tag next to a box on the page) to see its boxes in a card. Click a box to jump to it in the PDF. Or use **⛶** (top-left of a box when you hover it) to show the box full screen without moving the PDF; ‹ › or the arrow keys step through the other boxes, Esc closes.
- **Layout.** The chapter list, the PDF and the entities/play panel are separate panes. Drag the dividers between them to resize, or hide any of them with the buttons at the top. The layout is remembered, and the PDF keeps your place when its pane is resized or zoomed. The page box (🗎) in the PDF toolbar shows the current page; type a number to go there.
- **Chapters and subchapters.** Draw a box around a heading and choose **Chapter location…** to tie a chapter to its place in the document. Double-click a chapter to jump there. The Play tab shows the chapter's location box and the boxes of every entity in play.
- **Entities in chapters.** Entities come into play with the chapters they're assigned to. Pinned entities are always shown. A PDF's outline can be imported as the chapter tree. Drag a chapter onto another to make it a subchapter, or onto the top or bottom edge of a row to move it there; in edit mode → and ← nest and un-nest a chapter.
- **Player choices.** A chapter can ask a question such as "Did the party help Randalf?". Record the answer during play.
- Your work autosaves to the browser (IndexedDB, which also keeps the PDF). Use **Export** to download a `.paradash.xml` file and **Open** to load one. You can also edit the XML directly in the XML tab.

## Adventure format

```xml
<adventure version="1" title="…">
  <source kind="pdf" name="adventure.pdf" sha256="…"/>   <!-- or kind="text">…text…</source> -->
  <chapters>
    <chapter id="act2" title="Act 2" page="12">
      <chapter id="act2a" title="Sub-chapter"/>
    </chapter>
  </chapters>
  <choices>
    <choice id="helped_randalf" chapter="act2" label="Did the party help Randalf?">
      <option id="yes" label="Yes"/><option id="no" label="No"/>
    </choice>
  </choices>
  <entities>
    <entity id="randalf" type="character" name="Randalf-R-ALF-1" clearance="R" chapters="act2 act6" pinned="true">
      <anchor page="12" rects="x,y,w,h"/>   <!-- a box, as page fractions; boxes are shown in this order -->
      <anchor page="13" rects="x,y,w,h" rotate="90"/>   <!-- preview turned 90° clockwise -->
      <!-- chapters can have <anchor> children too; with pasted text, anchors are start/end char offsets -->
    </entity>
  </entities>
  <session current="act6"><record choice="helped_randalf" value="no"/></session>
</adventure>
```

The exported XML does not include the PDF itself; it is matched by its SHA-256 hash. If you open an adventure in a browser that doesn't have the PDF yet, you are asked to attach it.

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
