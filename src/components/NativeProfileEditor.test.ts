import {mount, flushPromises} from '@vue/test-utils';
import {expect, it, vi} from 'vitest';
import {createI18n} from 'vue-i18n';
import NativeProfileEditor from './NativeProfileEditor.vue';
import type {UserProfile} from '../types';

const profile = {address_city:'Brussel', first_name:'Test', last_name:'Buyer'} as UserProfile;
function editor(editCompany:boolean) {
  const save = vi.fn(async () => undefined);
  const i18n = createI18n({legacy:false,locale:'en',missingWarn:false,fallbackWarn:false,messages:{en:{}}});
  return {save,wrapper:mount(NativeProfileEditor,{props:{profile, editCompany, save},global:{plugins:[i18n]}})};
}
it('edits the company city without resending unrelated fields', async () => {
  const {wrapper, save}=editor(true);
  await wrapper.get('input[name=address_city]').setValue('Gent');
  await wrapper.get('form').trigger('submit');
  await flushPromises();
  expect(save).toHaveBeenCalledWith({address_city:'Gent'});
  expect(wrapper.emitted('close')).toHaveLength(1);
});
it('shows only contact fields for a secondary contact editing their own profile', () => {
  const {wrapper}=editor(false);
  expect(wrapper.find('input[name=address_city]').exists()).toBe(false);
  expect(wrapper.findAll('input')).toHaveLength(3);
});
