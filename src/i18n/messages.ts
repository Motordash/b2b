import en from './locales/en.json';
import nl from './locales/nl.json';
import fr from './locales/fr.json';
import de from './locales/de.json';
import portal from './portal';
import account from './account';
import quick from './quick';
import catalog from './catalog';
import admin from './admin';

function ui(locale: keyof typeof portal) {
  return {
    portal: portal[locale],
    catalog: catalog[locale],
    quick: quick[locale],
    management: admin[locale],
    accountUi: account[locale],
  };
}

export const messages = {
  nl: { ...nl, ...ui('nl') },
  en: { ...en, ...ui('en') },
  fr: { ...fr, ...ui('fr') },
  de: { ...de, ...ui('de') },
};
