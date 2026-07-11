import { describe, it, expect, vi } from 'vitest';
import { getBookCharacters } from '../../lib/getBookCharacters';

function makeQueryChain(result: unknown) {
  const chain: any = {
    eq: () => chain,
    order: () => chain,
    limit: () => Promise.resolve({ data: result }),
    then: (resolve: (value: unknown) => void) => resolve({ data: result }),
  };
  return chain;
}

describe('getBookCharacters', () => {
  it('returns every character in the book, with no position/auth gating of any kind', async () => {
    const characters = [
      { id: 'char-1', name: 'Alice' },
      { id: 'char-2', name: 'Bob' },
    ];
    const supabase = {
      from: vi.fn((table: string) => {
        if (table === 'characters') return { select: () => makeQueryChain(characters) };
        return { select: () => makeQueryChain([{ description: 'a description', portrait_url: null }]) };
      }),
    } as any;

    const result = await getBookCharacters(supabase, 'book-1');

    expect(result).toHaveLength(2);
    expect(result.map(c => c.name)).toEqual(['Alice', 'Bob']);
  });

  it('uses the earliest checkpoint snapshot (first appearance), never the latest, for spoiler safety', async () => {
    const orderSpy = vi.fn();
    const supabase = {
      from: vi.fn((table: string) => {
        if (table === 'characters') {
          return { select: () => makeQueryChain([{ id: 'char-1', name: 'Alice' }]) };
        }
        const chain: any = {
          eq: () => chain,
          order: (column: string, opts: { ascending: boolean }) => {
            orderSpy(column, opts);
            return chain;
          },
          limit: () => Promise.resolve({ data: [{ description: 'earliest desc', portrait_url: 'earliest.png' }] }),
        };
        return { select: () => chain };
      }),
    } as any;

    const result = await getBookCharacters(supabase, 'book-1');

    expect(orderSpy).toHaveBeenCalledWith('chunks(order_index)', { ascending: true });
    expect(result[0].description).toBe('earliest desc');
    expect(result[0].portraitUrl).toBe('earliest.png');
  });

  it('returns an empty array when the book has no characters', async () => {
    const supabase = {
      from: vi.fn(() => ({ select: () => makeQueryChain(null) })),
    } as any;

    const result = await getBookCharacters(supabase, 'book-1');
    expect(result).toEqual([]);
  });
});
