<script setup lang="ts">
import { EnvelopeIcon, PhoneIcon } from '@heroicons/vue/24/outline';
import { useAuthStore } from '@/stores/auth';
const auth = useAuthStore();
const year = new Date().getFullYear();
</script>

<template>
  <footer class="mt-auto border-t border-secondary-200 bg-white text-sm text-secondary-600">
    <div class="portal-width flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-4">
      <span class="text-xs font-medium">© {{ year }} 4Tparts B2B</span>
      <div class="flex flex-wrap items-center gap-x-5 gap-y-1">
        <a
          href="mailto:info@4Tparts.com"
          class="inline-flex min-h-9 items-center gap-2 hover:text-primary-800 hover:underline"
        >
          <EnvelopeIcon class="size-4" aria-hidden="true" />info@4Tparts.com
        </a>
        <span class="inline-flex min-h-9 items-center gap-2">
          <PhoneIcon class="size-4" aria-hidden="true" />{{
            $t('footer.contact.phone').split(':').pop()?.trim()
          }}
        </span>
      </div>
      <div
        v-if="!auth.isAuthenticated || auth.isAdmin || auth.isVerified"
        class="flex flex-wrap items-center gap-x-5 text-xs"
      >
        <RouterLink
          to="/privacy"
          class="inline-flex min-h-9 items-center hover:text-primary-800 hover:underline"
          >{{ $t('footer.bottom.privacy') }}</RouterLink
        >
        <RouterLink
          to="/terms"
          class="inline-flex min-h-9 items-center hover:text-primary-800 hover:underline"
          >{{ $t('footer.bottom.terms') }}</RouterLink
        >
      </div>
    </div>
  </footer>
</template>
