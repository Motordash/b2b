<template>
  <div class="mx-auto max-w-6xl">
    <header class="mb-6">
      <h1 class="text-2xl font-semibold tracking-tight text-secondary-900">
        {{ $t('profile.header.title') }}
      </h1>
      <p class="mt-1.5 text-sm text-secondary-600">{{ $t('profile.header.subtitle') }}</p>
    </header>

    <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(20rem,1fr)] lg:gap-6">
      <section ref="details" class="min-w-0 rounded-xl border border-secondary-200 bg-white">
        <header
          class="flex flex-wrap items-center justify-between gap-2 border-b border-secondary-200 px-4 py-3 sm:px-6"
        >
          <h2 class="py-1 text-lg font-semibold tracking-tight text-secondary-900">
            {{ $t('profile.sections.profileInfo') }}
          </h2>
          <button
            v-if="profile?.profile_source === 'erpnext' && !editing"
            ref="editButton"
            :disabled="refreshing"
            class="inline-flex min-h-10 items-center gap-2 rounded-lg border border-secondary-300 bg-white px-3 py-2 text-sm font-medium text-primary-700 hover:bg-primary-50 disabled:opacity-50"
            @click="startEditing"
          >
            <PencilSquareIcon aria-hidden="true" class="size-4" />
            {{ $t('common.actions.edit') }}
          </button>
        </header>
        <div class="px-4 sm:px-6">
          <p
            v-if="refreshFailed && !editing"
            role="alert"
            class="mt-4 rounded-lg bg-warning-50 p-3 text-sm text-warning-800"
          >
            {{ $t('accountUi.profileLoadError') }}
            <button class="ml-1 font-semibold underline" @click="refreshProfile">
              {{ $t('portal.retry') }}
            </button>
          </p>
          <p
            v-if="saved && !editing"
            role="status"
            class="mt-4 rounded-lg bg-success-50 p-3 text-sm text-success-800"
          >
            {{ $t('accountUi.profileSaved') }}
          </p>
          <NativeProfileEditor
            v-if="editing && profile"
            class="py-5"
            :profile="profile"
            :edit-company="Boolean(profile.can_edit_company)"
            :save="saveProfile"
            @close="stopEditing"
          />
          <div v-else class="divide-y divide-secondary-200">
            <section v-for="section in sections" :key="section.title" class="py-5">
              <h3 class="mb-4 flex items-center gap-2 font-semibold text-secondary-900">
                <component
                  :is="section.icon"
                  aria-hidden="true"
                  class="size-[18px] text-primary-600"
                />
                {{ $t(section.title) }}
              </h3>
              <dl class="grid gap-4 text-sm sm:grid-cols-2">
                <div v-for="field in section.fields" :key="field.key" class="min-w-0">
                  <dt class="text-secondary-600">{{ $t(field.label) }}</dt>
                  <dd class="mt-1 font-medium text-secondary-900 [overflow-wrap:anywhere]">
                    {{ profile?.[field.key] || $t('profile.fields.notProvided') }}
                  </dd>
                </div>
                <div v-if="section.title === 'accountUi.company'" class="sm:col-span-2">
                  <dt class="text-secondary-600">{{ $t('profile.fields.address') }}</dt>
                  <dd
                    class="mt-1 whitespace-pre-line font-medium leading-6 text-secondary-900 [overflow-wrap:anywhere]"
                  >
                    {{ address || $t('profile.fields.notProvided') }}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        </div>
      </section>

      <aside class="min-w-0 space-y-5">
        <section class="rounded-xl border border-secondary-200 bg-white p-4 sm:p-6">
          <h2 class="text-lg font-semibold tracking-tight text-secondary-900">
            {{ $t('profile.sections.accountStatus') }}
          </h2>
          <dl class="mt-3 divide-y divide-secondary-100 text-sm text-secondary-600">
            <div class="account-row">
              <dt>{{ $t('profile.status.accountStatus') }}</dt>
              <dd
                class="rounded-full px-2.5 py-1 text-xs font-semibold"
                :class="
                  authStore.isActiveUser
                    ? 'bg-success-50 text-success-700'
                    : 'bg-danger-50 text-danger-700'
                "
              >
                {{
                  $t(authStore.isActiveUser ? 'profile.status.active' : 'profile.status.inactive')
                }}
              </dd>
            </div>
            <div class="account-row">
              <dt>{{ $t('profile.status.verificationStatus') }}</dt>
              <dd
                class="rounded-full px-2.5 py-1 text-xs font-semibold"
                :class="
                  authStore.isVerified
                    ? 'bg-success-50 text-success-700'
                    : 'bg-warning-50 text-warning-800'
                "
              >
                {{
                  $t(
                    authStore.isVerified
                      ? 'profile.status.verified'
                      : 'profile.status.pendingVerification'
                  )
                }}
              </dd>
            </div>
            <div class="account-row">
              <dt>{{ $t('profile.status.accountType') }}</dt>
              <dd class="font-medium text-secondary-900">
                {{
                  $t(
                    profile?.role === 'admin'
                      ? 'profile.status.administrator'
                      : 'profile.status.businessCustomer'
                  )
                }}
              </dd>
            </div>
            <div class="account-row">
              <dt>{{ $t('profile.status.memberSince') }}</dt>
              <dd class="font-medium text-secondary-900">
                {{ formatDate(profile?.created_at ?? undefined) }}
              </dd>
            </div>
          </dl>
        </section>

        <section class="rounded-xl border border-secondary-200 bg-white p-2">
          <h2 class="sr-only">{{ $t('profile.sections.quickActions') }}</h2>
          <RouterLink
            v-for="link in links"
            :key="link.to"
            :to="link.to"
            class="flex items-center gap-3 rounded-lg p-3 text-primary-700 hover:bg-primary-50"
          >
            <component :is="link.icon" aria-hidden="true" class="size-5 shrink-0" />
            <span class="flex-1 text-sm">
              <span class="block font-semibold text-secondary-900">{{
                $t('profile.actions.' + link.label + '.title')
              }}</span>
              <span class="mt-0.5 block text-secondary-600">{{
                $t('profile.actions.' + link.label + '.description')
              }}</span>
            </span>
            <ChevronRightIcon aria-hidden="true" class="size-4 shrink-0" />
          </RouterLink>
          <button
            class="flex min-h-11 w-full items-center gap-3 rounded-lg p-3 text-sm font-medium text-secondary-700 hover:bg-danger-50 hover:text-danger-700"
            @click="authStore.logout"
          >
            <ArrowRightStartOnRectangleIcon aria-hidden="true" class="size-5" />
            {{ $t('profile.actions.signOut.title') }}
          </button>
        </section>
        <section
          v-if="!authStore.isVerified"
          class="rounded-xl border border-warning-200 bg-warning-50 p-4 text-sm leading-6 text-warning-800"
        >
          <h2 class="font-semibold">{{ $t('profile.verification.title') }}</h2>
          <p class="mt-1">{{ $t('profile.verification.message') }}</p>
        </section>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowRightStartOnRectangleIcon,
  BuildingOffice2Icon,
  ChevronRightIcon,
  ClipboardDocumentListIcon,
  CubeIcon,
  PencilSquareIcon,
  UserIcon,
} from '@heroicons/vue/24/outline';
import NativeProfileEditor from '../components/NativeProfileEditor.vue';
import { useAuthStore } from '../stores/auth';

const authStore = useAuthStore();

const { locale } = useI18n();
const profile = computed(() => authStore.userProfile);
const editing = ref(false);
const saved = ref(false);
const refreshFailed = ref(false);
const refreshing = ref(false);
const editButton = ref<HTMLButtonElement>();
const details = ref<HTMLElement>();

const contactFields = [
  { key: 'first_name', label: 'profile.fields.firstName' },
  { key: 'last_name', label: 'profile.fields.lastName' },
  { key: 'email', label: 'profile.fields.email' },
  { key: 'phone', label: 'profile.fields.phone' },
] as const;
const companyFields = [
  { key: 'company_name', label: 'profile.fields.companyName' },
  { key: 'btw_number', label: 'profile.fields.btwNumber' },
] as const;
const sections = [
  { title: 'accountUi.contact', icon: UserIcon, fields: contactFields },
  { title: 'accountUi.company', icon: BuildingOffice2Icon, fields: companyFields },
];
const address = computed(() => {
  const user = profile.value;
  return [
    [user?.address_street, user?.address_house_number].filter(Boolean).join(' '),
    [user?.address_postal_code, user?.address_city].filter(Boolean).join(' '),
    user?.address_country,
  ]
    .filter(Boolean)
    .join('\n');
});

const links = [
  { to: '/orders', icon: ClipboardDocumentListIcon, label: 'myOrders' },
  { to: '/products', icon: CubeIcon, label: 'browseProducts' },
];

async function startEditing() {
  saved.value = false;
  editing.value = true;
  await nextTick();
  details.value?.querySelector('input')?.focus({ preventScroll: true });
}

async function stopEditing() {
  editing.value = false;
  await nextTick();
  editButton.value?.focus({ preventScroll: true });
}

async function saveProfile(fields: Record<string, string>) {
  const values: Record<string, unknown> = {};
  const address: Record<string, string> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (key.startsWith('address_')) address[key.slice(8)] = value;
    else values[key] = value;
  }
  if (Object.keys(address).length) values.address = address;
  await authStore.loadProfile(values);
  refreshFailed.value = false;
  saved.value = true;
}

function formatDate(dateString?: string) {
  const date = dateString && new Date(dateString);
  if (!date || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(locale.value, { year: 'numeric', month: 'short', day: 'numeric' });
}

async function refreshProfile() {
  refreshing.value = true;
  refreshFailed.value = false;
  try {
    await authStore.loadProfile();
  } catch {
    refreshFailed.value = true;
  } finally {
    refreshing.value = false;
  }
}

// Make sure user profile is loaded
onMounted(() => {
  if (authStore.userProfile?.profile_source === 'erpnext') {
    void refreshProfile();
  } else if (!authStore.userProfile && authStore.user) {
    // Try to reload user profile if not available
    authStore.initAuth();
  }
});
</script>

<style scoped>
.account-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: space-between;
  align-items: center;
  padding-block: 0.75rem;
}
.account-row:last-child {
  padding-bottom: 0;
}
</style>
