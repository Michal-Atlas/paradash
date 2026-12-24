import { describe, expect, it } from 'vitest';
import { sortLibrary, upsertEntry, type LibraryEntry } from '../src/lib/state/persist';
import { lastEdited } from '../src/lib/time';

const e = (id: string, updated: number, title = id): LibraryEntry => ({ id, title, updated });

describe('adventure library', () => {
  it('lists the most recently changed first', () => {
    expect(sortLibrary([e('a', 1), e('b', 3), e('c', 2)]).map((x) => x.id)).toEqual(['b', 'c', 'a']);
  });

  it('replaces an entry by id, or adds it', () => {
    const list = [e('a', 1), e('b', 2)];
    expect(upsertEntry(list, e('a', 5, 'renamed'))).toEqual([e('a', 5, 'renamed'), e('b', 2)]);
    expect(upsertEntry(list, e('c', 3))).toEqual([...list, e('c', 3)]);
    expect(list).toEqual([e('a', 1), e('b', 2)]);
  });
});

describe('last edited', () => {
  const now = Date.UTC(2026, 11, 23, 12);
  it('says how long ago, then the date', () => {
    expect(lastEdited(now - 10_000, now)).toBe('edited just now');
    expect(lastEdited(now - 5 * 60_000, now)).toMatch(/5 minutes ago/);
    expect(lastEdited(now - 3 * 3600_000, now)).toMatch(/3 hours ago/);
    expect(lastEdited(now - 86400_000, now)).toMatch(/yesterday/);
    expect(lastEdited(now - 30 * 86400_000, now)).toMatch(/2026/);
  });
});
