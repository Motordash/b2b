import { describe, expect, it } from 'vitest';
import { catalogLocation, catalogParams, readCatalog, sortedPage } from './catalog';

describe('catalogue navigation', () => {
  it('maps URL filters to the public catalogue contract, using the category ID and the correct offset', () => {
    const state = readCatalog(
      {
        page: '3',
        size: '24',
        price: '50-100',
        in_stock: 'true',
        search: '  M8 & M10  ',
        view: 'list',
        sort: 'priceLowHigh',
      },
      'cat/cables'
    );
    expect(Object.fromEntries(new URLSearchParams(catalogParams(state)))).toEqual({
      category_id: 'cat/cables',
      limit: '24',
      offset: '48',
      min_price: '50',
      max_price: '100',
      in_stock: 'true',
      search: 'M8 & M10',
    });
    expect(catalogLocation(state)).toEqual({
      name: 'CategoryProducts',
      params: { categoryId: 'cat/cables' },
      query: {
        page: '3',
        size: '24',
        price: '50-100',
        in_stock: 'true',
        search: 'M8 & M10',
        view: 'list',
        sort: 'priceLowHigh',
      },
    });
  });

  it('drops invalid URL state and never passes invalid offsets or price keys to the API', () => {
    for (const page of ['-1', '3.5', '0', '1e3', '90000000000000000', '1000000', ['1', '2']]) {
      const state = readCatalog(
        {
          page,
          size: '0',
          price: 'constructor',
          sort: 'unsupported',
          in_stock: 'false',
          search: ['a', 'b'],
        },
        null
      );
      expect(catalogParams(state)).toBe('limit=12&offset=0');
      expect(state.sort).toBe('');
    }
    expect(readCatalog({ search: 'x'.repeat(141) }, '').search).toHaveLength(140);
  });

  it('keeps the open-ended price range and zero lower bound distinct', () => {
    expect(catalogParams(readCatalog({ price: '500+' }, ''))).toBe(
      'limit=12&offset=0&min_price=500'
    );
    expect(catalogParams(readCatalog({ price: '0-50' }, ''))).toBe(
      'limit=12&offset=0&min_price=0&max_price=50'
    );
  });

  it('sorts only the displayed page and restores the untouched API order', () => {
    const items = [
      { name: 'M12', price: 2 },
      { name: 'M8', price: 9 },
    ];
    expect(sortedPage(items, 'nameAZ', 'nl')[0]?.name).toBe('M8');
    expect(sortedPage(items, 'priceHighLow', 'nl')[0]?.price).toBe(9);
    expect(sortedPage(items, '', 'nl')).toBe(items);
    expect(items[0]?.name).toBe('M12');
  });
});
