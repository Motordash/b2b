import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

export function priceFormatter(locale: string) {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });
}

/** Format already-calculated euro amounts in the current interface language. */
export function usePriceFormatter() {
  const { locale } = useI18n();
  const formatter = computed(() => priceFormatter(locale.value));
  return (amount: number) => formatter.value.format(amount);
}
