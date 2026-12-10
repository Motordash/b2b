import { createI18n } from 'vue-i18n';
import { messages } from './messages';

const saved = localStorage.getItem('language');
const i18n = createI18n({
  legacy: false,
  locale: saved && Object.prototype.hasOwnProperty.call(messages, saved) ? saved : 'nl',
  fallbackLocale: 'en',
  messages,
});

export default i18n;
