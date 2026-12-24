# Paradash adventure format (`.paradash.xml`)

This is the file you get from **Export** and load with **Open**. It is also what Paradash keeps in the browser's storage. This document is the reference for the format: change it together with `src/lib/model/xml.ts`, and keep `tests/xml-format.test.ts` passing. That test loads the examples below.

Current version: **2**.

## Compatibility rules

These rules keep old files loading in new versions of Paradash. Follow them whenever the format changes.

1. **Old files keep loading.** A reader accepts every earlier version. Parts that no longer exist are ignored, not rejected; see [Version history](#version-history).
2. **Unknown content is ignored.** Elements and attributes that a reader doesn't know are skipped, so adding an optional element or attribute doesn't need a new version.
3. **Bump `version` only for incompatible changes**, meaning a change that would make an older Paradash misread a new file, not just skip a part of it. Examples are a changed meaning, a changed unit or a new required attribute. A reader refuses a file whose `version` is higher than its own, with a message, rather than guessing.
4. **Writers write only the current version** and omit attributes that hold their default value.
5. **Order is meaningful** where noted (entities, boxes, chapters): it is the order the user arranged and is kept as is.

## Structure

```xml
<?xml version="1.0" encoding="UTF-8"?>
<adventure version="2" id="0b5c3f1e-7d2a-4e8b-a6c4-93f1d2e85a70" title="The Glowing Cheese Incident">
  <source name="adventure.pdf" sha256="9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"/>
  <chapters>
    <chapter id="act1" title="Act 1: The Briefing" page="1">
      <anchor page="1" rects="0.07,0.30,0.41,0.03"/>
      <chapter id="act1-room" title="The Briefing Room" page="1"/>
    </chapter>
    <chapter id="act2" title="Act 2: The Corridor" page="2"/>
  </chapters>
  <entities>
    <entity id="gloria" type="character" name="Gloria-R-WRK-2" clearance="R" chapters="act1 act2" pinned="true">
      <anchor page="1" rects="0.07,0.53,0.41,0.10"/>
      <anchor page="1" rects="0.52,0.27,0.41,0.08"/>
    </entity>
    <entity id="note" type="other" name="Glow note" chapters="act2">
      <anchor page="2" rects="0.94,0.28,0.04,0.45" rotate="-90"/>
    </entity>
    <entity id="computer" type="character" name="The Computer" clearance="U"/>
  </entities>
  <session current="act1"/>
</adventure>
```

### `<adventure>` (root)

| Attribute | Required | Meaning |
|---|---|---|
| `version` | yes (missing means 1) | Format version, an integer. Readers refuse a version higher than their own. |
| `id` | no | A UUID that identifies the adventure. It stays the same through Export and Open, so opening a file whose `id` matches an adventure already saved in the browser replaces that adventure (as a step that can be undone) instead of adding a copy. Paradash gives an adventure without one a new UUID when it is opened. |
| `title` | no | Adventure title. Default: `Untitled adventure`. |

Children, each at most once and in any order: `<source>`, `<chapters>`, `<entities>`, `<session>`.

### `<source>`

The PDF the adventure was made from. The PDF itself is **not** in the file. It is stored in the browser and matched by its hash; if it is missing, Paradash asks for it.

| Attribute | Required | Meaning |
|---|---|---|
| `name` | no | File name, shown when asking for the PDF. |
| `sha256` | no | Lower-case hex SHA-256 of the PDF file's bytes. |

### `<chapters>` and `<chapter>`

`<chapters>` holds the top-level `<chapter>` elements in order. A `<chapter>` holds its location boxes (`<anchor>`) and then its subchapters (`<chapter>`), to any depth, in order.

| Attribute | Required | Meaning |
|---|---|---|
| `id` | yes | Unique among all chapters. Referenced by entities' `chapters` and by `<session current>`. |
| `title` | no | Shown title. Default: the `id`. |
| `page` | no | 1-based page where the chapter starts (used to jump there when it has no box). |

### `<entities>` and `<entity>`

`<entities>` holds the entities **in the order the user arranged them**; lists show them in this order. An entity's only content is its boxes (`<anchor>`), shown one after another **in document order**.

| Attribute | Required | Meaning |
|---|---|---|
| `id` | yes | Unique among entities. |
| `name` | yes | Shown name. |
| `type` | no | One of `character`, `quote`, `item`, `place`, `event`, `other`. Unknown or missing: `other`. |
| `clearance` | no | Paranoia clearance: one of `IR`, `R`, `O`, `Y`, `G`, `B`, `I`, `V`, `U`. Anything else is ignored. |
| `chapters` | no | Space-separated chapter ids during which the entity is in play. Assigning a chapter includes all its subchapters, so listing a subchapter of a listed chapter is redundant but allowed. |
| `pinned` | no | `true` means it is always in play. Any other value, or a missing attribute, means false. |

### `<anchor>`: a box on a PDF page

| Attribute | Required | Meaning |
|---|---|---|
| `page` | yes | 1-based page number. An anchor without a valid `page` is ignored. |
| `rects` | yes | One or more rectangles separated by `;`, each written `x,y,w,h` as **fractions of the page** (0–1) from its top-left corner, so they don't depend on zoom or resolution. The box is the smallest rectangle around all of them. Malformed rectangles are ignored. |
| `rotate` | no | Degrees, clockwise, to turn the box's content in previews (for sideways or tilted text), in the range −180 to 180. The box on the page itself is not turned. Default 0. |

Numbers are written with at most 4 decimals.

### `<session>`

| Attribute | Required | Meaning |
|---|---|---|
| `current` | no | Id of the chapter being played. |

## Version history

### Version 2 (current)

Paradash became PDF-only, and entities became boxes only.

- Later addition (optional, so no new version): the root's `id` attribute. Files without it load as before.

- `<source>` has only `name` and `sha256`. A version 1 `kind="text"` source and its text are ignored, leaving the adventure without a PDF. `kind="pdf"` is accepted and ignored.
- `<entity>` lost `aliases`, `<description>`, `<notes>` and `<when>`. Version 1 files with them load; that content is ignored.
- `<anchor>` with `start`/`end` (a text range in pasted text) is ignored.
- `<choices>` (with `<choice>` and `<option>`) and `<session>`'s `<record>` children are ignored.
- `rotate` on `<anchor>` was added. It was already written by late version 1 builds.

### Version 1

The first format: a PDF or pasted text as the source, entities with text, conditional text and player choices. Files without a `version` attribute are read as version 1.
