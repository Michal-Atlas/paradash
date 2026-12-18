<script lang="ts">
  import { app } from '../lib/state/app.svelte';
  import { CLEARANCES, ENTITY_TYPES, type Entity } from '../lib/model/types';
  import { variantStatus } from '../lib/model/conditions';
  import LinkedText from './LinkedText.svelte';
  import AnchorPreview from './AnchorPreview.svelte';

  let { entity: e }: { entity: Entity } = $props();

  const toggle = (list: string[], id: string) => {
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else list.push(id);
  };

  const mentionedBy = $derived(
    app.adv.entities.filter(
      (o) =>
        o.id !== e.id &&
        [o.description, o.notes, ...o.variants.map((v) => v.text)].some((t) =>
          app.matcher.find(t).some((m) => m.entityId === e.id),
        ),
    ),
  );

  function addVariant() {
    const c = app.adv.choices[0];
    e.variants.push({ choice: c?.id ?? '', is: c?.options[0]?.id ?? '', chapters: [], text: '' });
  }

  const STATUS: Record<string, string> = {
    active: 'showing now',
    'other-chapter': 'chosen, shown in other chapter',
    'not-chosen': 'other option chosen',
    pending: 'not decided yet',
  };
</script>

<div class="editor">
  <div class="row">
    <input class="name" bind:value={e.name} placeholder="Name" />
    <select bind:value={e.type}>
      {#each ENTITY_TYPES as t (t)}<option value={t}>{t}</option>{/each}
    </select>
    <select bind:value={e.clearance} title="Clearance">
      <option value={undefined}>—</option>
      {#each CLEARANCES as c (c)}<option value={c}>{c}</option>{/each}
    </select>
    <label class="pin"><input type="checkbox" bind:checked={e.pinned} /> pinned</label>
  </div>

  <label>
    Aliases <span class="hint">(separate with |; every alias is auto-linked)</span>
    <input
      value={e.aliases.join(' | ')}
      onchange={(ev) =>
        (e.aliases = ev.currentTarget.value
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean))}
    />
  </label>

  <fieldset>
    <legend>In play during</legend>
    {#if !app.flatChapters.length}<span class="hint">No chapters defined.</span>{/if}
    <div class="chapters">
      {#each app.flatChapters as f (f.chapter.id)}
        <label style:padding-left="{f.depth}rem">
          <input type="checkbox" checked={e.chapters.includes(f.chapter.id)} onchange={() => toggle(e.chapters, f.chapter.id)} />
          {f.chapter.title}
        </label>
      {/each}
    </div>
  </fieldset>

  <label>
    Description
    <textarea bind:value={e.description} rows="6"></textarea>
  </label>
  {#if e.description}
    <div class="preview"><LinkedText text={e.description} self={e.id} /></div>
  {/if}

  <fieldset>
    <legend>Depends on player choices</legend>
    {#each e.variants as v, i (i)}
      {@const choice = app.adv.choices.find((c) => c.id === v.choice)}
      <div class="variant">
        <div class="row">
          If
          <select bind:value={v.choice}>
            {#each app.adv.choices as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
          </select>
          =
          <select bind:value={v.is}>
            {#each choice?.options ?? [] as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
          </select>
          <span class="status s-{variantStatus(v, app.adv)}">{STATUS[variantStatus(v, app.adv)]}</span>
          <button class="icon danger" title="Remove" onclick={() => e.variants.splice(i, 1)}>✕</button>
        </div>
        <details>
          <summary class="hint">
            only in: {v.chapters.length ? v.chapters.map((c) => app.chapterById.get(c)?.title ?? c).join(', ') : 'any chapter'}
          </summary>
          <div class="chapters">
            {#each app.flatChapters as f (f.chapter.id)}
              <label style:padding-left="{f.depth}rem">
                <input type="checkbox" checked={v.chapters.includes(f.chapter.id)} onchange={() => toggle(v.chapters, f.chapter.id)} />
                {f.chapter.title}
              </label>
            {/each}
          </div>
        </details>
        <textarea bind:value={v.text} rows="2" placeholder="…then show this text"></textarea>
      </div>
    {/each}
    {#if app.adv.choices.length}
      <button onclick={addVariant}>＋ Add conditional text</button>
    {:else}
      <span class="hint">Define choices in the Choices tab first.</span>
    {/if}
  </fieldset>

  <label>
    GM notes <span class="hint">(shown whenever in play)</span>
    <textarea bind:value={e.notes} rows="3"></textarea>
  </label>

  {#if e.anchors.length}
    <fieldset>
      <legend>Source passages</legend>
      {#each e.anchors as a, i (i)}
        <div class="anchor">
          <AnchorPreview anchor={a} maxW={460} />
          <button class="icon danger" title="Remove link to source" onclick={() => e.anchors.splice(i, 1)}>✕</button>
        </div>
      {/each}
    </fieldset>
  {/if}

  {#if mentionedBy.length}
    <div class="hint">
      Mentioned by:
      {#each mentionedBy as o, i (o.id)}{i ? ', ' : ''}<button class="linkish" onclick={() => app.openEntity(o.id)}>{o.name}</button>{/each}
    </div>
  {/if}

  <div class="row end">
    <span class="hint">id: {e.id}</span>
    <button class="danger" onclick={() => confirm(`Delete “${e.name}”?`) && app.deleteEntity(e.id)}>Delete entity</button>
  </div>
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  .row {
    display: flex;
    gap: 0.35rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .row.end {
    justify-content: space-between;
  }
  .name {
    flex: 1;
    font-size: 1.1rem;
    font-weight: 600;
    min-width: 10rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: 0.85rem;
  }
  label.pin,
  .chapters label {
    flex-direction: row;
    align-items: center;
    gap: 0.3rem;
  }
  textarea {
    width: 100%;
  }
  fieldset {
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 0.4rem 0.6rem;
  }
  legend {
    font-size: 0.85rem;
    color: var(--muted);
  }
  .chapters {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    gap: 0.1rem 0.6rem;
  }
  .variant {
    border-left: 3px solid var(--warn);
    padding: 0.3rem 0 0.3rem 0.5rem;
    margin-bottom: 0.5rem;
  }
  .status {
    font-size: 0.75rem;
    padding: 0 0.4em;
    border-radius: 3px;
    background: var(--hover);
  }
  .s-active {
    background: var(--warn);
    color: #000;
  }
  .preview {
    font-size: 0.85rem;
    padding: 0.3rem 0.5rem;
    border: 1px dashed var(--line);
    border-radius: 4px;
    max-height: 12rem;
    overflow: auto;
  }
  .anchor {
    display: flex;
    gap: 0.3rem;
    align-items: flex-start;
    margin-bottom: 0.3rem;
  }
  .hint {
    color: var(--muted);
    font-size: 0.8rem;
  }
  .linkish {
    background: none;
    border: none;
    color: var(--accent);
    padding: 0;
    text-decoration: underline;
  }
</style>
