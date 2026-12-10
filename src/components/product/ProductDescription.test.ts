import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import ProductDescription from './ProductDescription';

it('preserves descriptive formatting and links without copying active markup', () => {
  const wrapper = mount(ProductDescription, {
    props: {
      content:
        '<p style="position:fixed" onpointerover="bad()">Size <strong>M8</strong></p>' +
        '<ul><li>Steel</li></ul><a href="https://example.test/docs">Manual</a>' +
        '<script>hidden()</script><a href="javascript:bad()">Text</a><svg onload="bad()"></svg>',
    },
  });
  expect(wrapper.get('p').attributes()).toEqual({});
  expect(wrapper.get('strong').text()).toBe('M8');
  expect(wrapper.get('li').text()).toBe('Steel');
  expect(wrapper.findAll('a')).toHaveLength(1);
  expect(wrapper.get('a').attributes('href')).toBe('https://example.test/docs');
  expect(wrapper.text()).toContain('Text');
  expect(wrapper.html()).not.toMatch(/script|svg|bad\(\)|hidden\(\)/);
});
