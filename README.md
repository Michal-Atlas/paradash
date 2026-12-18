# Paradash

A GM dashboard for running **Paranoia** (and other TTRPG) adventures, in the browser.

- Load an adventure as a **PDF** or **pasted text**. Select a passage, then choose **New entity**, **Add to description of…**, **Alias of…** or **New chapter here**.
- **Entities** are characters, quotes, items, places, events and other things. Each has aliases, a Paranoia clearance, chapters, a pin, GM notes, and links back to its source passages.
- Every mention of an entity's name or alias is **auto-linked**: in the source text, in the PDF text layer, and in other entities' text. Hover a link to see a preview card, which includes a crop of the PDF region.
- **Scanned PDFs.** Use the **▭ Box** tool (or Alt+drag) to draw a rectangle around a passage and turn it into an entity or a chapter location. **👁 OCR** reads the text inside the box. **OCR scanned pages** runs OCR (Tesseract.js, self-hosted, works offline) on every page without embedded text. This adds an invisible text layer, so names are auto-linked and text can be selected on scans too. OCR results are cached in the browser. Hovering an entity highlights its boxes on the page.
- **Analyze** (tab). Give the page where the adventure starts and Paradash reads the whole PDF, running OCR on scanned pages. It works out the column layout and suggests:
  - **locations**: the large headings (untick those that aren't places). They become subchapters under the chapter that starts on or before their page.
  - **characters** named like `Name-R-ABC-1`, also found when later written as just `Name-R`. Each comes with its clearance, aliases, a proposed description (the paragraph that introduces it), and the locations whose text mentions it, so it comes into play there.

  Review the list (hovering a row outlines its text on the page), edit names, untick what's wrong, and **Accept**. Re-running updates what already exists. **Remove auto-detected items** undoes it all. If detection misses things on your scan, use **show layout on pages** (columns, reading order, headings) and adjust the column count or heading size.
- Links on PDF pages (embedded text or OCR) are drawn as a coloured underline in the entity type's colour. Click one to open the entity; hover it for a preview card.
- **Chapters and subchapters.** Select a heading (or draw a box) and choose **Chapter location…** to tie a chapter to its place in the document. Double-click a chapter to jump there. The Play tab shows the chapter's own text.
- **Entities in chapters.** Entities come into play with the chapters they're assigned to. Pinned entities are always shown. A PDF's outline can be imported as the chapter tree.
- **Player choices.** A chapter can ask a question such as "Did the party help Randalf?". Record the answer during play. Entities can carry conditional text (`<when>` blocks) that appears once the answer is recorded, optionally only in later chapters.
- Your work autosaves to the browser (IndexedDB, which also keeps the PDF). Use **Export** to download a `.paradash.xml` file and **Open** to load one. You can also edit the XML directly in the XML tab.

## Adventure format

```xml
<adventure version="1" title="…">
  <source kind="pdf" name="adventure.pdf" sha256="…"/>   <!-- or kind="text">…text…</source> -->
  <chapters>
    <chapter id="act2" title="Act 2" page="12">
      <chapter id="food-vat-7" title="Food Vat 7" page="13" origin="auto"/>  <!-- origin="auto": made by Analyze -->
    </chapter>
  </chapters>
  <choices>
    <choice id="helped_randalf" chapter="act2" label="Did the party help Randalf?">
      <option id="yes" label="Yes"/><option id="no" label="No"/>
    </choice>
  </choices>
  <entities>
    <entity id="randalf" type="character" name="Randalf-R-ALF-1" aliases="Randalf | the old man"
            clearance="R" chapters="act2 act6" pinned="true">
      <description>…</description>
      <when choice="helped_randalf" is="no" chapters="act6">Randalf is evil because…</when>
      <anchor page="12" rects="x,y,w,h;…"/>   <!-- PDF region as page fractions; or start/end char offsets -->
      <!-- chapters can have <anchor> children too -->
      <notes>GM notes</notes>
    </entity>
  </entities>
  <analysis start="3" columns="auto" heading-factor="1.3" bare-names="false"/>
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
