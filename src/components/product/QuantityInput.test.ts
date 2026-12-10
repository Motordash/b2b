import { describe, expect, it } from 'vitest';
import { mountWithPlugins } from '../../tests/helpers';
import QuantityInput from './QuantityInput.vue';

describe('catalogue quantity control', () => {
  it('permits editing and clamps complete input to the range provided by the cart', async () => {
    const wrapper = mountWithPlugins(QuantityInput, {
      props: { label: 'Cable', modelValue: 2, min: 2, max: 9 },
    });
    const input = wrapper.get('input');
    await input.setValue('');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    await input.setValue('21');
    await input.trigger('blur');
    expect(wrapper.emitted('update:modelValue')?.slice(-1)[0]).toEqual([9]);
    await input.setValue('3.5');
    await input.trigger('blur');
    expect(wrapper.emitted('update:modelValue')?.flat()).not.toContain(3.5);
  });

  it('uses descriptive, disabled controls at the lower and upper bounds', async () => {
    const wrapper = mountWithPlugins(QuantityInput, {
      props: { label: 'Cable', modelValue: 2, min: 2, max: 4 },
    });
    const [minus, plus] = wrapper.findAll('button');
    expect(minus?.attributes('aria-label')).toContain('Cable');
    expect(minus?.attributes('disabled')).toBeDefined();
    await plus?.trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([[3]]);
    await wrapper.setProps({ modelValue: 4 });
    expect(plus?.attributes('disabled')).toBeDefined();
    await wrapper.setProps({ disabled: true });
    expect(minus?.attributes('disabled')).toBeDefined();
    expect(wrapper.get('input').attributes('disabled')).toBeDefined();
  });
});
