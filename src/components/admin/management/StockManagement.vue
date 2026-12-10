<template>
  <ChannelStockManagement v-if="showChannelStock" @unsupported="fallback" />
  <section v-else class="admin-panel" :aria-label="t('management.stock')">
    <AdminToolbar
      v-model="search"
      :maxlength="140"
      :placeholder="t('management.searchProducts')"
      :active="Boolean(stock || link)"
    >
      <label class="admin-label">
        {{ t('management.stock') }}
        <select v-model="stock" class="admin-input">
          <option value="">{{ t('management.allProducts') }}</option>
          <option value="high">{{ t('management.inStock') }} (&gt;10)</option>
          <option value="low">{{ t('management.lowStock') }} (1–10)</option>
          <option value="out">{{ t('management.outOfStock') }}</option>
        </select>
      </label>
      <label class="admin-label">
        Shopify
        <select v-model="link" class="admin-input">
          <option value="">{{ t('management.allProducts') }}</option>
          <option value="linked">{{ t('management.linked') }}</option>
          <option value="unlinked">{{ t('management.unlinked') }}</option>
        </select>
      </label>
      <button v-if="search || stock || link" type="button" class="admin-quiet" @click="clear">
        {{ t('management.clear') }}
      </button>
      <template #actions
        ><button type="button" class="admin-btn" :disabled="loading" @click="refresh">
          <ArrowPathIcon aria-hidden="true" class="size-4" :class="{ 'animate-spin': loading }" />{{
            t('management.refresh')
          }}
        </button></template
      >
    </AdminToolbar>
    <div ref="results" tabindex="-1" class="admin-results" :aria-busy="loading">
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
        class="admin-alert m-4 flex flex-wrap items-center justify-between gap-2"
        role="alert"
      >
        {{ t('management.stockError')
        }}<button type="button" class="admin-btn" @click="refresh">
          {{ t('categories.tryAgain') }}
        </button>
      </div>
      <p v-else-if="loading" class="admin-message" role="status">
        {{ t('common.actions.loading') }}
      </p>
      <p v-else-if="!visible.length" class="admin-message" role="status">
        {{ t('management.noProducts') }}
      </p>
      <table v-else class="admin-table" :aria-label="t('management.stock')">
        <thead>
          <tr>
            <th scope="col">{{ t('management.article') }}</th>
            <th scope="col">{{ t('management.stock') }}</th>
            <th scope="col">Shopify</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="product in visible" :key="product.id">
            <th scope="row" class="admin-wide text-left">
              <div class="flex items-center gap-3">
                <AdminThumbnail :src="product.image_url" />
                <div>
                  <p class="font-semibold text-secondary-900">{{ product.name }}</p>
                  <p class="mt-0.5 font-mono text-xs font-normal text-secondary-500">
                    {{ product.b2b_sku || product.part_number }}
                  </p>
                </div>
              </div>
            </th>
            <td :data-label="t('management.stock')">
              <span
                class="admin-badge"
                :class="
                  stockOf(product) === 0
                    ? 'bg-danger-50 text-danger-700'
                    : stockOf(product) <= 10
                      ? 'bg-warning-50 text-warning-800'
                      : 'bg-success-50 text-success-700'
                "
                >{{ stockOf(product) }}</span
              >
            </td>
            <td data-label="Shopify">
              {{
                t(
                  product.inventory?.shopify_variant_id
                    ? 'management.linked'
                    : 'management.unlinked'
                )
              }}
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
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowPathIcon } from '@heroicons/vue/24/outline';
import ChannelStockManagement from './ChannelStockManagement.vue';
import AdminToolbar from '../AdminToolbar.vue';
import AdminThumbnail from '../AdminThumbnail.vue';
import Pagination from '../../Pagination.vue';
import { pageSizes } from '../listing';
import { stockOf, useAdminProducts } from '../useAdminProducts';

const { t } = useI18n();
const {
  search,
  stock,
  link,
  visible,
  total,
  pageSize,
  page,
  goToPage,
  changeSize,
  clear,
  loading,
  failed,
  refresh,
} = useAdminProducts();

const showChannelStock = ref(true);
function fallback() {
  showChannelStock.value = false;
  void refresh();
}
</script>
