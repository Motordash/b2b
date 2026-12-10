<script setup lang="ts">
import { useNotificationStore } from '@/stores/notifications';
import {
  CheckCircleIcon,
  InformationCircleIcon,
  ExclamationTriangleIcon,
  XCircleIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline';

const store = useNotificationStore();
const icons = {
  success: { icon: CheckCircleIcon, color: 'text-success-600' },
  error: { icon: XCircleIcon, color: 'text-danger-600' },
  warning: { icon: ExclamationTriangleIcon, color: 'text-warning-600' },
  info: { icon: InformationCircleIcon, color: 'text-primary-600' },
};
</script>

<template>
  <Teleport to="body">
    <section
      class="pointer-events-none fixed inset-x-0 bottom-0 z-[9999] ml-auto max-h-[70dvh] w-full max-w-md space-y-2 overflow-y-auto px-3 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6"
      :aria-label="$t('portal.notifications')"
    >
      <TransitionGroup name="notice">
        <div
          v-for="item in store.notifications"
          :key="item.id"
          :role="item.type === 'error' ? 'alert' : 'status'"
          class="pointer-events-auto flex items-start gap-3 rounded-xl border border-secondary-200 bg-white p-4 text-sm shadow-lg"
        >
          <component
            :is="icons[item.type].icon"
            class="size-5 shrink-0"
            :class="icons[item.type].color"
            aria-hidden="true"
          />
          <div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <p class="font-semibold text-secondary-900">{{ item.title }}</p>
            <p v-if="item.message" class="mt-1 text-secondary-600">{{ item.message }}</p>
            <button
              v-if="item.action"
              type="button"
              class="mt-2 font-medium text-primary-700 underline"
              @click="item.action.handler"
            >
              {{ item.action.label }}
            </button>
          </div>
          <button
            type="button"
            :aria-label="$t('notification.close')"
            class="-m-2 grid size-10 shrink-0 place-items-center rounded-lg text-secondary-600 hover:bg-secondary-100"
            @click="store.removeNotification(item.id)"
          >
            <XMarkIcon class="size-5" aria-hidden="true" />
          </button>
        </div>
      </TransitionGroup>
    </section>
  </Teleport>
</template>

<style scoped>
.notice-enter-active,
.notice-leave-active {
  transition: opacity 150ms ease;
}
.notice-enter-from,
.notice-leave-to {
  opacity: 0;
}
</style>
