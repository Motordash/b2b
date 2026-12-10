<template>
  <div class="relative">
    <input
      v-bind="$attrs"
      v-model="password"
      :type="visible ? 'text' : 'password'"
      :disabled="disabled"
      class="block min-h-11 w-full rounded-lg border border-secondary-300 bg-white py-2 pl-3 pr-12 text-base text-secondary-900 placeholder:text-secondary-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-secondary-50"
    />
    <button
      type="button"
      class="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg text-secondary-500 hover:text-primary-800"
      :aria-label="$t(visible ? 'accountUi.hidePassword' : 'accountUi.showPassword')"
      :aria-controls="String($attrs.id)"
      :disabled="disabled"
      @click="visible = !visible"
    >
      <component :is="visible ? EyeSlashIcon : EyeIcon" aria-hidden="true" class="size-5" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { EyeIcon, EyeSlashIcon } from '@heroicons/vue/24/outline';

defineOptions({ inheritAttrs: false });
defineProps<{ disabled?: boolean }>();
const password = defineModel<string>({ required: true });
const visible = ref(false);
</script>
