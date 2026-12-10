import { describe, expect, it } from 'vitest';
import { mountWithPlugins } from '@/tests/helpers';
import Pagination from './Pagination.vue';

function render(props = {}) {
  return mountWithPlugins(Pagination, {
    locale: 'nl',
    props: { page: 1, pageSize: 30, total: 1197, ...props },
  });
}

describe('Pagination', () => {
  it('keeps the current page and both ends reachable in large catalogues', async () => {
    const page = render({ page: 20 });
    expect(page.text()).toContain('571–600');
    expect(page.get('[aria-current="page"]').text()).toBe('20');
    expect(
      page
        .findAll('button')
        .map((button) => button.text())
        .filter(Boolean)
    ).toEqual(['1', '19', '20', '21', '40']);
    await page.get('button[aria-label="Pagina 40"]').trigger('click');
    expect(page.emitted('change')).toEqual([[40]]);
  });

  it('uses the real last range and disables impossible directions', async () => {
    const page = render({ page: 40 });
    expect(page.text()).toContain('1.171–1.197 van 1.197');
    expect(page.get('button[aria-label="Volgende pagina"]').attributes('disabled')).toBeDefined();
    await page.get('button[aria-label="Vorige pagina"]').trigger('click');
    expect(page.emitted('change')).toEqual([[39]]);
    await page.setProps({ page: 1 });
    expect(page.get('button[aria-label="Vorige pagina"]').attributes('disabled')).toBeDefined();
  });

  it('shows just the range and directions above long tables', async () => {
    const nav = render({ compact: true, pageSizes: [30, 60] });
    expect(nav.findAll('button')).toHaveLength(2);
    expect(nav.find('select').exists()).toBe(false);
    expect(nav.text()).toContain('1–30 van 1.197');
    await nav.setProps({ total: 30 });
    expect(nav.find('nav').exists()).toBe(false);
  });

  it('only emits valid sizes and locks pending requests', async () => {
    const page = render({ pageSizes: [60, 30, -1, 30] });
    expect(page.findAll('option').map((option) => option.text())).toEqual(['30', '60']);
    await page.get('select').setValue('60');
    expect(page.emitted('size-change')).toEqual([[60]]);
    await page.setProps({ busy: true });
    await page.get('button[aria-label="Volgende pagina"]').trigger('click');
    expect(page.emitted('change')).toBeUndefined();
  });

  it('handles mobile page entry and a shrinking result set', async () => {
    const page = render();
    await page.get('input').setValue('9');
    await page.get('form').trigger('submit');
    expect(page.emitted('change')).toEqual([[9]]);
    await page.setProps({ page: 9, total: 3 });
    expect(page.text()).toContain('1–3 van 3');
    expect(page.find('button').exists()).toBe(false);
    await page.setProps({ total: 0 });
    expect(page.find('nav').exists()).toBe(false);
  });
});
