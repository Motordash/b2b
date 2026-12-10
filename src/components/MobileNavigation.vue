<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowRightStartOnRectangleIcon, XMarkIcon } from '@heroicons/vue/24/outline';
import { useAuthStore } from '@/stores/auth';
import LanguageSwitcher from './LanguageSwitcher.vue';
import { usePortalLinks } from './portalLinks';

const props = defineProps<{ isOpen: boolean }>();
const emit = defineEmits<{ close: []; logout: [] }>();
const { t } = useI18n();
const auth = useAuthStore();
const links = usePortalLinks();
const dialog = ref<HTMLDialogElement>();
watch(
  () => props.isOpen,
  (open) => {
    if (open) dialog.value?.showModal();
    else dialog.value?.close();
  },
  { flush: 'post' }
);
</script>

<template>
  <Teleport to="body">
    <dialog
      id="mobile-menu"
      ref="dialog"
      :aria-label="t('navigation.menu')"
      class="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(90vw,23rem)] max-w-none border-none bg-white p-0 text-secondary-900 backdrop:bg-primary-900/45"
      @cancel.prevent="emit('close')"
      @click.self="emit('close')"
    >
      <div class="flex min-h-full flex-col px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div class="mb-2 flex items-center justify-between">
          <span class="text-lg font-semibold">{{ t('navigation.menu') }}</span>
          <button
            type="button"
            autofocus
            class="grid size-11 place-items-center rounded-lg hover:bg-primary-50"
            :aria-label="t('portal.close')"
            @click="emit('close')"
          >
            <XMarkIcon class="size-6" aria-hidden="true" />
          </button>
        </div>
        <nav
          class="space-y-1 border-y border-secondary-200 py-3"
          :aria-label="t('navigation.menu')"
        >
          <RouterLink
            v-for="link in links"
            :key="link.key"
            :to="link.to"
            class="portal-option"
            :class="link.active && 'bg-primary-100 font-semibold'"
            :aria-current="link.active ? 'page' : undefined"
            @click="emit('close')"
          >
            <component :is="link.icon" class="size-5" aria-hidden="true" />
            {{ link.title }}
          </RouterLink>
        </nav>
        <div class="py-2"><LanguageSwitcher align-left /></div>
        <div class="mt-auto border-t border-secondary-200 pt-4">
          <p class="truncate px-3 text-sm font-semibold">{{ auth.user?.company_name }}</p>
          <p class="mb-2 truncate px-3 text-xs text-secondary-600">{{ auth.user?.email }}</p>
          <button type="button" class="portal-option" @click="emit('logout')">
            <ArrowRightStartOnRectangleIcon class="size-5" aria-hidden="true" />
            {{ t('navigation.signOut') }}
          </button>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>
