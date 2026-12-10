<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowLeftIcon,
  BuildingStorefrontIcon,
  ChevronRightIcon,
  PlusIcon,
} from '@heroicons/vue/24/outline';
import AdminDialog from '../AdminDialog.vue';
import AdminThumbnail from '../AdminThumbnail.vue';
import Pagination from '../../Pagination.vue';
import { type Item, pageSize, useCatalogPage } from './catalogPage';

defineProps<{ editing: boolean }>();
const emit = defineEmits<{ close: []; select: [product: Item | null] }>();
const { t } = useI18n();
const searching = ref(false);
const { rows, total, page, query, loading, failed, refresh, changePage } = useCatalogPage(false);
const linked = computed(() => rows.value.filter((row) => row.shopify_variant_id));
const other = computed(() => rows.value.filter((row) => !row.shopify_variant_id));
const results = ref<HTMLElement>();

function startSearch() {
  searching.value = true;
  void refresh();
}
async function goToPage(target: number) {
  await changePage(target);
  results.value?.scrollTo?.(0, 0);
}
</script>

<template>
  <AdminDialog
    v-if="!editing && !searching"
    compact
    :title="t('management.addProduct')"
    @close="emit('close')"
  >
    <div class="grid gap-3">
      <button
        v-for="choice in ['importB2c', 'newProduct'] as const"
        :key="choice"
        type="button"
        class="group flex w-full items-center gap-3 rounded-xl border border-secondary-200 p-4 text-left transition-colors hover:border-primary-500 hover:bg-primary-50 focus-visible:ring-2 focus-visible:ring-primary-600"
        @click="choice === 'importB2c' ? startSearch() : emit('select', null)"
      >
        <span
          class="grid size-11 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-700 group-hover:bg-white"
        >
          <component
            :is="choice === 'importB2c' ? BuildingStorefrontIcon : PlusIcon"
            class="size-6"
            aria-hidden="true"
          />
        </span>
        <span class="flex-1">
          <span class="block font-semibold">{{ t('management.' + choice) }}</span>
          <span class="mt-1 block text-sm text-secondary-600">{{
            t(choice === 'importB2c' ? 'management.importHint' : 'management.newHint')
          }}</span>
        </span>
        <ChevronRightIcon class="size-5 shrink-0 text-secondary-500" aria-hidden="true" />
      </button>
    </div>
  </AdminDialog>
  <AdminDialog v-else-if="!editing" :title="t('management.importB2c')" @close="emit('close')">
    <label class="admin-label">
      {{ t('management.searchB2c') }}
      <input
        v-model="query"
        class="admin-input"
        type="search"
        autofocus
        maxlength="100"
        :placeholder="t('management.searchHint')"
      />
    </label>
    <div
      ref="results"
      class="mt-4 max-h-[45dvh] overflow-y-auto overscroll-contain"
      :aria-busy="loading"
    >
      <div v-if="failed" role="alert" class="admin-alert">
        {{ t('management.catalogError') }}
        <button type="button" class="admin-btn" @click="refresh">
          {{ t('categories.tryAgain') }}
        </button>
      </div>
      <p v-else-if="loading" class="admin-message" role="status">
        {{ t('common.actions.loading') }}
      </p>
      <template v-else>
        <p v-if="!linked.length" class="admin-message" role="status">{{ t('management.noB2c') }}</p>
        <ul class="divide-y divide-secondary-100">
          <li v-for="row in linked" :key="row.item_code">
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-lg px-1 py-3 text-left hover:bg-primary-50 focus-visible:-outline-offset-2"
              @click="emit('select', row)"
            >
              <AdminThumbnail :src="row.image_url" />
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-semibold">{{ row.name }}</span>
                <span class="font-mono text-xs text-secondary-500">{{ row.item_code }}</span>
              </span>
              <span class="flex shrink-0 items-center gap-1 text-sm font-semibold text-primary-700"
                >{{ t('management.chooseProduct')
                }}<ChevronRightIcon class="size-4" aria-hidden="true"
              /></span>
            </button>
          </li>
        </ul>
        <!-- Unlisted ERP-only products can be restored without copying or linking them to Shopify. -->
        <details
          v-if="query.trim() && other.length"
          class="mt-2 rounded-lg bg-secondary-50 p-3 text-sm"
        >
          <summary class="cursor-pointer font-medium">
            {{ t('management.erpOnly') }} ({{ other.length }})
          </summary>
          <button
            v-for="row in other"
            :key="row.item_code"
            type="button"
            class="mt-2 flex w-full items-center gap-2 text-left hover:underline"
            @click="emit('select', row)"
          >
            <AdminThumbnail :src="row.image_url" /><span>{{ row.name }} · {{ row.item_code }}</span>
          </button>
        </details>
      </template>
    </div>
    <Pagination
      v-if="total > pageSize && !failed"
      compact
      class="mt-3"
      :total="total"
      :page="page"
      :page-size="pageSize"
      :busy="loading"
      @change="goToPage"
    />
    <template #actions>
      <button type="button" class="admin-btn mr-auto" @click="searching = false">
        <ArrowLeftIcon class="size-4" aria-hidden="true" />{{ t('management.back') }}
      </button>
      <button type="button" class="admin-quiet" @click="emit('close')">
        {{ t('common.actions.cancel') }}
      </button>
    </template>
  </AdminDialog>
</template>
