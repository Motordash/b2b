import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { router } from './router';
import i18n from './i18n';

import './style.css';
import App from './App.vue';
import { useAuthStore } from './stores/auth';

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);

app.use(router);
app.use(i18n);
app.mount('#app');

const previewExit = document.querySelector<HTMLFormElement>('form[action="/_exit"]');
previewExit?.addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await useAuthStore(pinia).endSession();
  } finally {
    previewExit.submit();
  }
});
