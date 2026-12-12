<template>
  <section class="space-y-4" :aria-label="t('management.users')">
    <div class="admin-panel">
      <AdminToolbar
        v-model="search"
        :placeholder="t('management.usersSearch')"
        :active="Boolean(verification || account)"
      >
        <label class="admin-label">
          {{ t('management.verification') }}
          <select v-model="verification" class="admin-input">
            <option value="">
              {{ t('management.allUsers')
              }}<template v-if="!loading && !failed"> ({{ allUsers.length }})</template>
            </option>
            <option value="unverified">
              {{ t('management.unverified')
              }}<template v-if="!loading && !failed"> ({{ unverifiedUsers.length }})</template>
            </option>
            <option value="verified">
              {{ t('management.verified')
              }}<template v-if="!loading && !failed"> ({{ verifiedUsers.length }})</template>
            </option>
          </select>
        </label>
        <label class="admin-label">
          {{ t('management.accountStatus') }}
          <select v-model="account" class="admin-input">
            <option value="">{{ t('management.allStatuses') }}</option>
            <option value="active">{{ t('common.status.active') }}</option>
            <option value="inactive">{{ t('common.status.inactive') }}</option>
          </select>
        </label>
        <button
          v-if="search || verification || account"
          type="button"
          class="admin-quiet"
          @click="
            search = '';
            verification = '';
            account = '';
          "
        >
          {{ t('management.clear') }}
        </button>
      </AdminToolbar>

      <div ref="results" class="admin-results" tabindex="-1" :aria-busy="loading">
        <Pagination
          v-if="total > pageSize && !failed"
          compact
          class="admin-page-top"
          :page="page"
          :page-size="pageSize"
          :total="total"
          :busy="loading"
          @change="goToPage"
        />
        <div
          v-if="failed"
          role="alert"
          class="admin-alert m-4 flex flex-wrap items-center justify-between gap-2"
        >
          {{ t('management.usersError') }}
          <button type="button" class="admin-btn" @click="loadUsers">
            {{ t('categories.tryAgain') }}
          </button>
        </div>
        <p v-else-if="loading" role="status" class="admin-message">
          {{ t('common.actions.loading') }}
        </p>
        <p v-else-if="!visible.length" class="admin-message" role="status">
          {{ t('management.noUsers') }}
        </p>
        <table v-else class="admin-table" :aria-label="t('management.users')">
          <thead>
            <tr>
              <th scope="col">{{ t('management.user') }}</th>
              <th scope="col">{{ t('management.company') }}</th>
              <th scope="col">{{ t('management.role') }}</th>
              <th scope="col">{{ t('management.status') }}</th>
              <th scope="col">{{ t('management.since') }}</th>
              <th scope="col" class="text-right">
                <span class="sr-only">{{ t('management.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in visible" :key="user.id">
              <th scope="row" class="admin-wide text-left">
                <div class="flex items-center gap-3">
                  <span
                    class="hidden size-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-semibold text-primary-700 lg:inline-flex"
                    aria-hidden="true"
                    >{{ initials(user) }}</span
                  >
                  <div class="min-w-0">
                    <button
                      type="button"
                      class="text-left font-semibold text-secondary-900 hover:underline"
                      @click="selectedUser = user"
                    >
                      {{ name(user) }}
                    </button>
                    <p class="mt-0.5 text-xs font-normal text-secondary-600">{{ user.email }}</p>
                    <p v-if="user.phone" class="text-xs font-normal text-secondary-600">
                      {{ user.phone }}
                    </p>
                  </div>
                </div>
              </th>
              <td class="admin-wide">
                <p class="font-medium text-secondary-900">{{ user.company_name || '—' }}</p>
                <p
                  v-if="user.profile_source === 'registration'"
                  class="mt-1 text-xs text-warning-800"
                >
                  {{ t('management.registrationOnly') }}
                </p>
                <p v-if="user.btw_number" class="mt-0.5 text-xs text-secondary-600">
                  {{ user.btw_number }}
                  <span
                    v-if="user.btw_number_validated === 1"
                    :title="t('management.checkPassed')"
                    class="text-success-700"
                    >· VIES ✓</span
                  >
                </p>
              </td>
              <td class="md:whitespace-nowrap" :data-label="t('management.role')">
                {{ t('management.' + user.role) }}
              </td>
              <td class="admin-wide max-md:order-3">
                <div class="flex flex-wrap gap-1.5">
                  <span
                    class="admin-badge"
                    :class="
                      user.is_verified === 1
                        ? 'bg-success-50 text-success-700'
                        : 'bg-warning-50 text-warning-800'
                    "
                    >{{
                      t(user.is_verified === 1 ? 'management.verified' : 'management.unverified')
                    }}</span
                  >
                  <span
                    class="admin-badge"
                    :class="
                      user.is_active === 1
                        ? 'bg-secondary-100 text-secondary-600'
                        : 'bg-danger-50 text-danger-700'
                    "
                    >{{
                      t(user.is_active === 1 ? 'common.status.active' : 'common.status.inactive')
                    }}</span
                  >
                </div>
              </td>
              <td class="lg:whitespace-nowrap" :data-label="t('management.since')">
                {{ formatDate(user.created_at) }}
              </td>
              <td class="admin-wide max-md:order-4">
                <div class="admin-row-actions flex flex-wrap items-center justify-end gap-1">
                  <button type="button" class="admin-btn" @click="selectedUser = user">
                    {{ t('management.view') }}
                  </button>
                  <button
                    type="button"
                    class="admin-quiet"
                    @click="ask(user, user.is_active === 1 ? 'deactivate' : 'activate')"
                  >
                    {{ t(user.is_active === 1 ? 'management.deactivate' : 'management.activate') }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pagination
        v-if="!failed"
        class="admin-pagination"
        :page="page"
        :page-size="pageSize"
        :total="total"
        :page-sizes="pageSizes"
        :busy="loading"
        @change="goToPage"
        @size-change="changeSize"
      />
    </div>

    <AdminDialog v-if="selectedUser" :title="t('management.userDetails')" @close="closeModal">
      <NativeProfileEditor
        v-if="editingProfile"
        :profile="selectedUser"
        :edit-company="true"
        :save="saveCompanyProfile"
        @close="editingProfile = false"
      />
      <div v-else class="space-y-5 text-sm">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 class="text-base font-semibold">{{ name(selectedUser) }}</h3>
            <p class="text-secondary-600">{{ selectedUser.email }}</p>
            <p v-if="selectedUser.phone" class="text-secondary-600">{{ selectedUser.phone }}</p>
          </div>
          <button
            v-if="selectedUser.profile_source === 'erpnext'"
            type="button"
            class="admin-btn"
            @click="editingProfile = true"
          >
            {{ t('common.actions.edit') }}
          </button>
        </div>
        <p
          v-if="selectedUser.profile_source === 'registration'"
          class="rounded-lg bg-warning-50 p-3 text-warning-800"
        >
          {{ t('management.registrationDetails') }}
        </p>
        <dl class="grid gap-4 rounded-lg bg-secondary-50 p-4 sm:grid-cols-2">
          <div>
            <dt>{{ t('profile.fields.companyName') }}</dt>
            <dd class="font-medium">{{ selectedUser.company_name || '—' }}</dd>
          </div>
          <div v-if="selectedUser.btw_number">
            <dt>{{ t('profile.fields.btwNumber') }}</dt>
            <dd class="font-medium">{{ selectedUser.btw_number }}</dd>
            <dd
              class="text-xs"
              :class="
                selectedUser.btw_number_validated === 1 ? 'text-success-700' : 'text-secondary-600'
              "
            >
              {{
                t(
                  selectedUser.btw_number_validated === 1
                    ? 'management.checkPassed'
                    : 'management.unchecked'
                )
              }}
            </dd>
          </div>
          <div v-if="selectedUser.address_street" class="sm:col-span-2">
            <dt>{{ t('profile.fields.address') }}</dt>
            <dd class="font-medium">
              {{ selectedUser.address_street }} {{ selectedUser.address_house_number }}<br />
              {{ selectedUser.address_postal_code }} {{ selectedUser.address_city }}<br />{{
                selectedUser.address_country
              }}
            </dd>
          </div>
        </dl>
        <section
          v-if="selectedUser.btw_verified_name || selectedUser.btw_verified_address"
          class="space-y-1 rounded-lg border border-primary-200 bg-primary-50 p-4 text-primary-900"
        >
          <h3 class="font-semibold">{{ t('management.registered') }}</h3>
          <p>{{ selectedUser.btw_verified_name }}</p>
          <p class="whitespace-pre-line">{{ selectedUser.btw_verified_address }}</p>
          <p v-if="selectedUser.btw_verified_at" class="text-xs">
            {{ t('management.verifiedOn', { date: formatDate(selectedUser.btw_verified_at) }) }}
          </p>
        </section>
        <p
          v-if="selectedUser.btw_number && selectedUser.address_street"
          class="text-sm text-secondary-600"
        >
          {{ t('management.registeredNote') }}
        </p>
        <dl class="grid grid-cols-2 gap-3">
          <div>
            <dt>{{ t('management.role') }}</dt>
            <dd class="font-medium">{{ t('management.' + selectedUser.role) }}</dd>
          </div>
          <div>
            <dt>{{ t('management.since') }}</dt>
            <dd class="font-medium">{{ formatDate(selectedUser.created_at) }}</dd>
          </div>
          <div>
            <dt>{{ t('management.accountStatus') }}</dt>
            <dd class="font-medium">
              {{ t(selectedUser.is_active ? 'common.status.active' : 'common.status.inactive') }}
            </dd>
          </div>
          <div>
            <dt>{{ t('management.verification') }}</dt>
            <dd class="font-medium">
              {{ t(selectedUser.is_verified ? 'management.verified' : 'management.unverified') }}
            </dd>
          </div>
        </dl>
        <p v-if="failed" class="admin-alert" role="alert">{{ t('management.usersError') }}</p>
        <div v-if="selectedUser.role === 'customer'" class="border-t border-secondary-200 pt-4">
          <button
            type="button"
            :disabled="failed || busy"
            :class="selectedUser.is_verified ? 'admin-btn' : 'admin-primary'"
            @click="ask(selectedUser, selectedUser.is_verified ? 'unverify' : 'verify')"
          >
            {{ t(selectedUser.is_verified ? 'management.unverify' : 'management.verify') }}
          </button>
        </div>
      </div>
    </AdminDialog>

    <AdminDialog
      v-if="confirmation"
      compact
      :title="t('management.' + confirmation.type)"
      :busy="busy"
      @close="confirmation = null"
    >
      <p class="text-sm">
        {{ t('management.' + confirmation.type + 'Prompt', { name: name(confirmation.user) }) }}
      </p>
      <p v-if="actionFailed" class="admin-alert mt-3" role="alert">
        {{ t('management.saveError') }}
      </p>
      <template #actions>
        <button type="button" :disabled="busy" class="admin-btn" @click="confirmation = null">
          {{ t('common.actions.cancel') }}
        </button>
        <button
          type="button"
          :disabled="busy"
          :class="
            ['deactivate', 'unverify'].includes(confirmation.type)
              ? 'admin-danger'
              : 'admin-primary'
          "
          @click="executeConfirmation"
        >
          {{ t(busy ? 'management.saving' : 'management.' + confirmation.type) }}
        </button>
      </template>
    </AdminDialog>
  </section>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import NativeProfileEditor from '../../NativeProfileEditor.vue';
import { useAuthStore } from '../../../stores/auth';
import type { UserProfile } from '../../../types';
import Pagination from '../../Pagination.vue';
import AdminToolbar from '../AdminToolbar.vue';
import AdminDialog from '../AdminDialog.vue';
import { pageSizes, useLocalPages } from '../listing';

const { t, locale } = useI18n();
const authStore = useAuthStore();
const loading = ref(false);
const allUsers = ref<UserProfile[]>([]);
const selectedUser = ref<UserProfile | null>(null);
const editingProfile = ref(false);
async function saveCompanyProfile(fields: Record<string, string>) {
  const id = selectedUser.value!.id;
  const updated = await authStore.updateCompanyProfile(id, fields);
  allUsers.value = allUsers.value.map((user) => (user.id === id ? updated : user));
  if (selectedUser.value?.id === id) selectedUser.value = updated;
}

const search = ref('');
const account = ref('');
const verification = ref('');
const failed = ref(false);
const actionFailed = ref(false);
const busy = ref(false);
const unverifiedUsers = computed(() =>
  allUsers.value.filter((user) => user.is_verified !== 1 && user.role === 'customer')
);
const verifiedUsers = computed(() =>
  allUsers.value.filter((user) => user.is_verified === 1 || user.role === 'admin')
);

const filtered = computed(() => {
  const term = search.value.trim().toLowerCase();
  const source =
    verification.value === 'verified'
      ? verifiedUsers.value
      : verification.value === 'unverified'
        ? unverifiedUsers.value
        : allUsers.value;
  return source.filter((user) => {
    if (account.value && (user.is_active === 1) !== (account.value === 'active')) return false;
    return (
      !term ||
      [user.first_name, user.last_name, user.company_name, user.email, user.btw_number, user.phone]
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  });
});

const { page, pageSize, total, visible, goToPage, changeSize } = useLocalPages(filtered, [
  search,
  verification,
  account,
]);

async function loadUsers() {
  loading.value = true;
  failed.value = false;
  try {
    const users = await authStore.getAllUsers();
    if (!Array.isArray(users)) throw new Error();
    allUsers.value = users;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

function name(user: UserProfile) {
  return (
    [user.first_name, user.last_name].filter(Boolean).join(' ') || user.company_name || user.email
  );
}

function initials(user: UserProfile) {
  return (
    [user.first_name, user.last_name].map((part) => part?.trim().charAt(0)).join('') ||
    user.email?.charAt(0) ||
    ''
  ).toUpperCase();
}

function formatDate(date?: string | null) {
  return date
    ? new Date(date).toLocaleDateString(locale.value, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '—';
}

function closeModal() {
  editingProfile.value = false;
  selectedUser.value = null;
}

type Action = 'verify' | 'unverify' | 'activate' | 'deactivate';
const confirmation = ref<{ type: Action; user: UserProfile } | null>(null);

function ask(user: UserProfile, type: Action) {
  actionFailed.value = false;
  confirmation.value = { user, type };
}

async function executeConfirmation() {
  if (busy.value || !confirmation.value) return;
  const { type, user } = confirmation.value;
  busy.value = true;
  actionFailed.value = false;
  try {
    if (type === 'verify' || type === 'unverify') {
      await authStore.updateUserVerification(user.id, type === 'verify');
    } else {
      await authStore.updateUserStatus(user.id, type === 'activate');
    }
    await loadUsers();
    confirmation.value = null;
    if (selectedUser.value?.id === user.id) {
      selectedUser.value = allUsers.value.find((current) => current.id === user.id) ?? null;
    }
  } catch {
    actionFailed.value = true;
  } finally {
    busy.value = false;
  }
}

onMounted(loadUsers);
</script>
