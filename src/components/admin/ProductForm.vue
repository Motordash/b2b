<template>
  <div class="admin-panel mx-auto max-w-5xl">
    <div class="px-4 py-4 sm:px-6 border-b border-gray-200">
      <h2 class="text-lg font-semibold text-gray-900">
        {{ t(isEditing ? 'management.editProduct' : 'management.newProduct') }}
      </h2>
    </div>

    <form class="divide-y divide-gray-200" @submit.prevent="submitForm" @keydown.enter.prevent>
      <!-- Images -->
      <div class="px-4 py-5 sm:px-6">
        <div
          v-if="isEditing && originalImages.length > 0 && !imagesModified"
          class="mb-3 p-2.5 bg-primary-50 border border-primary-200 rounded-lg text-sm text-primary-800"
        >
          {{ t('management.imagesKept') }}
        </div>
        <div
          v-if="imagesModified"
          class="mb-3 p-2.5 bg-yellow-50 border border-yellow-200 rounded-lg text-sm text-yellow-800"
        >
          {{ t('management.imagesChanged') }}
        </div>
        <ImageUpload
          v-model="form.images"
          :max-images="8"
          :max-file-size="10"
          @uploading="uploading = $event"
        />
      </div>

      <!-- Basic Information -->
      <div class="px-4 py-5 sm:px-6">
        <h3 class="mb-4 text-base font-semibold text-secondary-900">
          {{ t('management.information') }}
        </h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <!-- Name -->
          <div class="md:col-span-2">
            <label for="name" class="block text-sm font-medium text-gray-700 mb-1">{{
              t('management.productName')
            }}</label>
            <input
              id="name"
              v-model="form.name"
              type="text"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              :placeholder="t('management.productName')"
            />
          </div>

          <!-- Description -->
          <div class="md:col-span-2">
            <span id="description-label" class="block text-sm font-medium text-gray-700 mb-1">{{
              t('management.description')
            }}</span>
            <div class="border border-gray-300 rounded-lg overflow-hidden">
              <div class="bg-gray-50 px-2 py-1.5 border-b border-gray-300 flex gap-1">
                <button
                  type="button"
                  class="px-2 py-1 text-sm border border-gray-300 rounded bg-white hover:bg-gray-100"
                  :title="t('management.bold')"
                  :aria-label="t('management.bold')"
                  @click="formatText('bold')"
                >
                  <strong>B</strong>
                </button>
                <button
                  type="button"
                  class="px-2 py-1 text-sm border border-gray-300 rounded bg-white hover:bg-gray-100"
                  :title="t('management.italic')"
                  :aria-label="t('management.italic')"
                  @click="formatText('italic')"
                >
                  <em>I</em>
                </button>
                <button
                  type="button"
                  class="px-2 py-1 text-sm border border-gray-300 rounded bg-white hover:bg-gray-100"
                  :title="t('management.underline')"
                  :aria-label="t('management.underline')"
                  @click="formatText('underline')"
                >
                  <u>U</u>
                </button>
              </div>
              <div
                ref="descriptionEditor"
                role="textbox"
                aria-labelledby="description-label"
                aria-multiline="true"
                contenteditable="true"
                class="w-full px-3 py-2 min-h-[80px] text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                :placeholder="t('management.description')"
                style="white-space: pre-wrap"
                @input="onDescriptionChange"
                @blur="onDescriptionChange"
                @focus="onEditorFocus"
                @keydown.enter.stop
              ></div>
            </div>
          </div>

          <!-- Category -->
          <div>
            <label for="category" class="block text-sm font-medium text-gray-700 mb-1">{{
              t('management.category')
            }}</label>
            <select
              id="category"
              v-model="form.category_id"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            >
              <option value="">{{ t('management.selectCategory') }}</option>
              <option
                v-for="category in availableCategories"
                :key="category.id"
                :value="category.id"
              >
                {{ getIndentedCategoryName(category) }}
              </option>
            </select>
          </div>

          <!-- Brand -->
          <div>
            <label for="brand" class="block text-sm font-medium text-gray-700 mb-1">{{
              t('management.brand')
            }}</label>
            <input
              id="brand"
              v-model="form.brand"
              type="text"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              :placeholder="t('management.brand')"
            />
          </div>
          <!-- Shopify Product ID -->
          <div v-if="!props.erpManagedStock">
            <label for="shopifyProductId" class="block text-sm font-medium text-gray-700 mb-1"
              >Shopify Product ID</label
            >
            <input
              id="shopifyProductId"
              v-model="form.shopify_product_id"
              type="text"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder="Shopify Product ID"
            />
          </div>

          <!-- Shopify Product Search -->
          <div
            v-if="!props.erpManagedStock"
            class="md:col-span-2 border border-gray-200 bg-gray-50 rounded-lg p-4"
          >
            <h4 class="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <svg
                class="w-4 h-4 text-gray-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
              {{ t('management.shopifySearch') }}
            </h4>

            <!-- Search Input -->
            <div class="mb-3 flex flex-col sm:flex-row gap-2">
              <input
                v-model="shopifySearchQuery"
                type="text"
                :placeholder="t('management.shopifyQuery')"
                :aria-label="t('management.shopifyQuery')"
                class="min-w-0 flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                @keyup.enter="searchShopifyProducts"
              />
              <button
                type="button"
                :disabled="shopifySearchLoading"
                class="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium transition-colors whitespace-nowrap"
                @click="searchShopifyProducts"
              >
                {{
                  t(shopifySearchLoading ? 'common.actions.loading' : 'management.shopifySearch')
                }}
              </button>
            </div>

            <!-- Search Results -->
            <div v-if="shopifySearchResults.length > 0" class="max-h-60 overflow-y-auto space-y-2">
              <div
                v-for="variant in shopifySearchResults"
                :key="variant.id"
                class="p-3 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition"
              >
                <div class="font-semibold text-sm text-gray-900">{{ variant.title }}</div>
                <div class="text-xs text-gray-600 mt-1">
                  <span class="font-mono">Variant ID:</span> {{ extractShopifyId(variant.id) }}
                </div>
                <div class="text-xs text-gray-600">
                  <span class="font-mono">Inventory ID:</span>
                  {{ extractShopifyId(variant.inventoryItemId) }}
                </div>
                <div class="text-xs text-gray-600">
                  <span class="font-mono">SKU:</span> {{ variant.sku || 'N/A' }} |
                  <span class="font-mono">{{ t('management.totalStock') }}</span>
                  {{ variant.inventoryQuantity }}
                </div>

                <!-- Multiple Locations Display -->
                <div
                  v-if="variant.inventoryLevels && variant.inventoryLevels.length > 0"
                  class="mt-2 space-y-1"
                >
                  <div class="text-xs font-semibold text-gray-700">
                    {{ t('management.locations') }}
                  </div>
                  <button
                    v-for="location in variant.inventoryLevels"
                    :key="location.locationId"
                    type="button"
                    class="w-full text-left px-2 py-1.5 bg-primary-50 border border-primary-200 rounded-lg text-xs hover:bg-primary-100 transition"
                    @click="selectShopifyVariantWithLocation(variant, location)"
                  >
                    <div class="flex justify-between items-center">
                      <span class="font-medium">{{ location.locationName }}</span>
                      <span class="text-primary-700 font-semibold"
                        >{{ location.available }} {{ t('management.units') }}</span
                      >
                    </div>
                    <div class="text-gray-500 text-[10px] font-mono">
                      ID: {{ extractShopifyId(location.locationId) }}
                    </div>
                  </button>
                </div>

                <!-- Fallback if no locations -->
                <div v-else class="mt-2">
                  <button
                    type="button"
                    class="w-full px-2 py-1.5 bg-yellow-50 border border-yellow-300 rounded text-xs text-yellow-800"
                    @click="selectShopifyVariant(variant)"
                  >
                    {{ t('management.noLocations') }}
                  </button>
                </div>
              </div>
            </div>

            <!-- Selected Variant Info -->
            <div
              v-if="form.shopify_variant_id"
              class="mt-3 p-2 bg-green-100 border border-green-300 rounded text-sm relative"
            >
              <button
                type="button"
                class="absolute top-2 right-2 w-6 h-6 flex items-center justify-center bg-red-500 text-white rounded-full hover:bg-red-600 transition"
                :title="t('management.unlink')"
                :aria-label="t('management.unlink')"
                @click="delinkShopifyProduct"
              >
                ✕
              </button>
              <div class="font-semibold text-green-900">{{ t('management.shopifyLinked') }}</div>
              <div class="text-xs text-green-700 mt-1">
                Variant ID: {{ form.shopify_variant_id }}
              </div>
              <div v-if="form.shopify_inventory_item_id" class="text-xs text-green-700">
                Inventory Item ID: {{ form.shopify_inventory_item_id }}
              </div>
              <div v-if="form.shopify_location_id" class="text-xs text-green-700">
                Location ID: {{ form.shopify_location_id }}
              </div>
              <div
                v-if="!form.shopify_location_id"
                class="text-xs text-yellow-700 mt-1 font-semibold"
              >
                {{ t('management.locationRequired') }}
              </div>
            </div>

            <!-- Shopify Stock Display (Read-Only) -->
            <div
              v-if="form.shopify_variant_id"
              class="mt-3 p-3 bg-gray-50 border border-gray-200 rounded-lg"
            >
              <div class="flex items-center justify-between">
                <div>
                  <div class="text-xs font-medium text-gray-500">
                    Shopify · {{ t('management.stock') }}
                  </div>
                  <div class="text-xl font-bold text-gray-900">{{ shopifyTotalStock }}</div>
                </div>
                <div class="text-xs text-gray-400 text-right max-w-[200px]">
                  {{ t('management.shopifySync') }}
                </div>
              </div>
            </div>

            <!-- Error Display -->
            <div v-if="shopifySearchError" class="admin-alert mt-3" role="alert">
              {{ shopifySearchError }}
            </div>
          </div>

          <!-- Standalone Stock Management (No Shopify Link) -->
          <div
            v-if="!props.erpManagedStock && !form.shopify_variant_id"
            class="md:col-span-2 border border-green-200 bg-green-50 rounded-lg p-4"
          >
            <h4 class="text-sm font-semibold text-green-900 mb-2 flex items-center gap-2">
              {{ t('management.stock') }}
            </h4>
            <p class="text-xs text-gray-600 mb-3">
              {{ t('management.localStock') }}
            </p>

            <div class="mb-3">
              <label for="standaloneTotal" class="block text-xs font-medium text-gray-700 mb-1">{{
                t('management.available')
              }}</label>
              <input
                id="standaloneTotal"
                v-model.number="standaloneStock.total_stock"
                type="number"
                min="0"
                class="w-full px-3 py-2 border border-green-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500 text-center font-semibold"
              />
            </div>

            <p v-if="standaloneStockError" class="admin-alert mb-2" role="alert">
              {{ standaloneStockError }}
            </p>
            <div
              class="p-2 bg-primary-50 border border-primary-200 rounded-lg text-xs text-primary-800"
            >
              {{ t('management.linkNote') }}
            </div>
          </div>

          <p v-if="props.erpManagedStock" class="md:col-span-2 text-sm text-gray-600">
            {{ t('management.erpStock') }}
          </p>

          <!-- Part Number -->
          <div>
            <label for="partNumber" class="block text-sm font-medium text-gray-700 mb-1">{{
              t('management.part')
            }}</label>
            <input
              id="partNumber"
              v-model="form.part_number"
              type="text"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              :placeholder="t('management.part')"
            />
          </div>

          <!-- B2B SKU -->
          <div>
            <label for="b2bSku" class="block text-sm font-medium text-gray-700 mb-1">
              B2B SKU <span class="text-xs text-gray-400">({{ t('management.auto') }})</span>
            </label>
            <input
              id="b2bSku"
              v-model="form.b2b_sku"
              type="text"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder="TP-00001"
            />
          </div>
        </div>
      </div>

      <!-- Pricing -->
      <div class="px-4 py-5 sm:px-6">
        <h3 class="mb-4 text-base font-semibold text-secondary-900">
          {{ t('management.prices') }}
        </h3>
        <div class="grid grid-cols-2 md:grid-cols-2 gap-4">
          <div>
            <label for="price" class="block text-sm font-medium text-gray-700 mb-1"
              >{{ t('management.price') }} (€)</label
            >
            <input
              id="price"
              v-model.number="form.price"
              type="number"
              step="0.01"
              min="0"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder="0.00"
            />
          </div>
          <div>
            <label for="originalPrice" class="block text-sm font-medium text-gray-700 mb-1"
              >{{ t('management.originalPrice') }} (€)</label
            >
            <input
              id="originalPrice"
              v-model.number="form.original_price"
              type="number"
              step="0.01"
              min="0"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder="0.00"
            />
          </div>

          <div class="col-span-2">
            <label
              class="flex items-center gap-2 p-3 border border-yellow-200 bg-yellow-50 rounded-lg cursor-pointer"
            >
              <input
                v-model="form.coming_soon"
                type="checkbox"
                class="h-4 w-4 text-yellow-600 focus:ring-yellow-500 border-gray-300 rounded"
              />
              <div>
                <span class="text-sm font-medium text-gray-800">{{
                  t('productDetail.comingSoon')
                }}</span>
                <p class="text-xs text-gray-500">{{ t('management.later') }}</p>
              </div>
            </label>
          </div>

          <div>
            <label for="unit" class="block text-sm font-medium text-gray-700 mb-1">{{
              t('management.unit')
            }}</label>
            <input
              id="unit"
              v-model="form.unit"
              type="text"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              :placeholder="t('management.unitsHint')"
            />
          </div>
          <div>
            <label for="minOrderQuantity" class="block text-sm font-medium text-gray-700 mb-1">{{
              t('management.minQty')
            }}</label>
            <input
              id="minOrderQuantity"
              v-model.number="form.min_order_quantity"
              type="number"
              min="1"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder="1"
            />
          </div>
          <div>
            <label for="maxOrderQuantity" class="block text-sm font-medium text-gray-700 mb-1">{{
              t('management.maxQty')
            }}</label>
            <input
              id="maxOrderQuantity"
              v-model.number="form.max_order_quantity"
              type="number"
              min="1"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              :placeholder="t('management.unlimited')"
            />
          </div>
        </div>
      </div>

      <!-- Physical Properties -->
      <div class="px-4 py-5 sm:px-6">
        <h3 class="mb-4 text-base font-semibold text-secondary-900">
          {{ t('management.dimensions') }}
        </h3>
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label for="weight" class="block text-sm font-medium text-gray-700 mb-1"
              >{{ t('management.weight') }} (kg)</label
            >
            <input
              id="weight"
              v-model.number="form.weight"
              type="number"
              step="0.01"
              min="0"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder="0.00"
            />
          </div>
          <div>
            <label for="length" class="block text-sm font-medium text-gray-700 mb-1"
              >{{ t('management.length') }} (cm)</label
            >
            <input
              id="length"
              v-model.number="form.dimensions.length"
              type="number"
              step="0.01"
              min="0"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder="0.00"
            />
          </div>
          <div>
            <label for="width" class="block text-sm font-medium text-gray-700 mb-1"
              >{{ t('management.width') }} (cm)</label
            >
            <input
              id="width"
              v-model.number="form.dimensions.width"
              type="number"
              step="0.01"
              min="0"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder="0.00"
            />
          </div>
          <div>
            <label for="height" class="block text-sm font-medium text-gray-700 mb-1"
              >{{ t('management.height') }} (cm)</label
            >
            <input
              id="height"
              v-model.number="form.dimensions.height"
              type="number"
              step="0.01"
              min="0"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder="0.00"
            />
          </div>
        </div>
      </div>

      <!-- Tags -->
      <div class="px-4 py-5 sm:px-6">
        <h3 class="mb-4 text-base font-semibold text-secondary-900">{{ t('management.tags') }}</h3>
        <div class="space-y-2">
          <div v-for="(_, index) in form.tags" :key="index" class="flex gap-2">
            <input
              v-model="form.tags[index]"
              type="text"
              :placeholder="t('management.tag')"
              :aria-label="t('management.tag')"
              class="min-w-0 flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            />
            <button
              type="button"
              class="px-2 py-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg text-sm transition-colors"
              @click="removeTag(index)"
            >
              {{ t('common.actions.delete') }}
            </button>
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-1 text-primary-600 hover:text-primary-800 text-sm font-medium"
            @click="addTag"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M12 6v6m0 0v6m0-6h6m-6 0H6"
              />
            </svg>
            {{ t('management.addTag') }}
          </button>
        </div>
      </div>

      <!-- Specifications -->
      <div class="px-4 py-5 sm:px-6">
        <h3 class="mb-4 text-base font-semibold text-secondary-900">{{ t('management.specs') }}</h3>
        <div class="space-y-2">
          <div
            v-for="(spec, index) in form.specifications"
            :key="index"
            class="flex flex-col sm:flex-row gap-2"
          >
            <input
              v-model="spec.key"
              type="text"
              :placeholder="t('management.property')"
              :aria-label="t('management.property')"
              class="min-w-0 flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            />
            <input
              v-model="spec.value"
              type="text"
              :placeholder="t('management.value')"
              :aria-label="t('management.value')"
              class="min-w-0 flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            />
            <button
              type="button"
              class="px-2 py-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg text-sm transition-colors self-end sm:self-auto"
              @click="removeSpecification(index)"
            >
              {{ t('common.actions.delete') }}
            </button>
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-1 text-primary-600 hover:text-primary-800 text-sm font-medium"
            @click="addSpecification"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M12 6v6m0 0v6m0-6h6m-6 0H6"
              />
            </svg>
            {{ t('management.addSpec') }}
          </button>
        </div>
      </div>

      <!-- Submit Buttons -->
      <div
        class="sticky bottom-0 z-10 flex flex-wrap justify-end gap-3 rounded-b-xl border-t border-secondary-200 bg-white px-4 py-3 sm:px-6"
      >
        <p v-if="saveFailed" class="admin-alert w-full" role="alert">
          {{ t('management.saveError') }}
        </p>
        <button type="button" class="admin-btn" :disabled="loading" @click="$emit('cancel')">
          {{ t('common.actions.cancel') }}
        </button>
        <button
          type="submit"
          :disabled="loading || uploading || !!standaloneStockError"
          class="admin-primary"
        >
          {{
            t(
              loading
                ? 'management.saving'
                : isEditing
                  ? 'common.actions.save'
                  : 'management.newProduct'
            )
          }}
        </button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, nextTick, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useProductStore } from '../../stores/products';
import { useCategoryStore } from '../../stores/categories';
import { useAuthStore } from '../../stores/auth';
import ImageUpload from './ImageUpload.vue';
import type { ProductWithRelations } from '../../types';

const { t } = useI18n();

interface Props {
  product?: ProductWithRelations | null;
  erpManagedStock?: boolean;
}

const props = defineProps<Props>();
const emit = defineEmits<{
  cancel: [];
  save: [];
}>();

const productStore = useProductStore();
const categoryStore = useCategoryStore();
const authStore = useAuthStore();
const loading = ref(false);
const uploading = ref(false);
const saveFailed = ref(false);

// Track if images were explicitly modified by the user
const imagesModified = ref(false);
const originalImages = ref<string[]>([]);

// Get available categories sorted by display order
const availableCategories = computed(() => {
  return categoryStore.categories.filter((cat) => cat.is_active);
});

// Helper to show indented category names for nested structure
const getIndentedCategoryName = (category: any) => {
  if (!category.parentId) return category.name;
  return `└ ${category.name}`;
};

// Inventory linking variables
const enableInventoryLinking = ref(false);
const selectedInventoryProduct = ref<any>(null);

// Shopify product search variables
const shopifySearchQuery = ref('');
const shopifySearchResults = ref<any[]>([]);
const shopifySearchLoading = ref(false);
const shopifySearchError = ref('');

// Stock display for Shopify-linked products (read-only)
const shopifyTotalStock = ref(0); // Total stock from Shopify (read-only)

// Standalone stock management (for products without Shopify link)
const standaloneStock = reactive({
  total_stock: 0,
});

// Computed validation for standalone stock
const standaloneStockError = computed(() => {
  if (props.erpManagedStock || form.shopify_variant_id) return '';
  if (standaloneStock.total_stock < 0) {
    return t('management.stockNegative');
  }
  return '';
});

// Form data structure - use snake_case to match backend
const form = reactive({
  id: '', // Will be set for editing, ignored for new products
  name: '',
  description: '',
  price: 0,
  original_price: 0,
  image_url: '',
  images: [] as string[],
  category_id: '',
  coming_soon: false,
  brand: '',
  part_number: '',
  b2b_sku: '', // Custom B2B SKU
  specifications: [] as Array<{ key: string; value: string }>,
  unit: '',
  min_order_quantity: 1,
  max_order_quantity: null as number | null,
  tags: [] as string[],
  weight: null as number | null,
  dimensions: {
    length: 0,
    width: 0,
    height: 0,
    unit: 'cm',
  },
  // Shopify inventory linking fields - stored in product_inventory table
  shopify_product_id: '',
  shopify_variant_id: '',
  shopify_inventory_item_id: '', // Required for inventory sync
  shopify_location_id: '', // Required for inventory sync
});

const isEditing = computed(() => !!props.product);

// Initialize form data when editing
onMounted(async () => {
  // Load categories
  await categoryStore.fetchCategories();

  if (props.product) {
    // Build images array from product data - prioritize images array, fallback to image_url
    const productImages =
      props.product.images && props.product.images.length > 0
        ? [...props.product.images]
        : props.product.image_url
          ? [props.product.image_url]
          : [];

    // Store original images for comparison (to detect if user made changes)
    originalImages.value = [...productImages];

    Object.assign(form, {
      id: props.product.id,
      name: props.product.name,
      description: props.product.description || '',
      price: props.product.price,
      original_price: props.product.original_price || 0,
      image_url: props.product.image_url || '',
      category_id: props.product.category_id || '',
      coming_soon: props.product.coming_soon === 1,
      brand: props.product.brand || '',
      part_number: props.product.part_number || '',
      b2b_sku: props.product.b2b_sku || '', // Custom B2B SKU
      images: productImages,
      specifications: props.product.specifications || [],
      unit: props.product.unit || '',
      min_order_quantity: props.product.min_order_quantity || 1,
      max_order_quantity: props.product.max_order_quantity || null,
      tags: props.product.tags || [],
      weight: props.product.weight || null,
      dimensions: props.product.dimensions || { length: 0, width: 0, height: 0, unit: 'cm' },
      // Shopify inventory linking fields - from product_inventory table if available
      shopify_product_id: props.product.inventory?.shopify_product_id || '',
      shopify_variant_id: props.product.inventory?.shopify_variant_id || '',
      shopify_inventory_item_id: props.product.inventory?.shopify_inventory_item_id || '',
      shopify_location_id: props.product.inventory?.shopify_location_id || '',
    });

    // Enable inventory linking if product has inventory data
    enableInventoryLinking.value = !!(
      props.product.inventory?.shopify_variant_id || props.product.inventory?.shopify_product_id
    );

    // Load existing stock allocation if available
    if (props.product.inventory) {
      shopifyTotalStock.value = props.product.inventory.stock || 0;
    }

    // If editing and has inventory link, load inventory info
    if (props.product.inventory?.shopify_variant_id) {
      loadInventoryInfo(props.product.inventory.shopify_variant_id);
    }
  }

  // Initialize the rich text editor after Vue has rendered
  await nextTick();
  if (descriptionEditor.value) {
    if (form.description) {
      descriptionEditor.value.innerHTML = form.description;
    } else {
      descriptionEditor.value.innerHTML = '';
    }
  }
});

// Watch for image changes to track if user modified them
watch(
  () => form.images,
  (newImages) => {
    // Compare with original images to detect changes
    const newSet = new Set(newImages);
    const originalSet = new Set(originalImages.value);

    // Mark as modified if the sets are different
    if (
      newImages.length !== originalImages.value.length ||
      newImages.some((img) => !originalSet.has(img)) ||
      originalImages.value.some((img) => !newSet.has(img))
    ) {
      imagesModified.value = true;
    }
  },
  { deep: true }
);

const addTag = () => {
  form.tags.push('');
};

const removeTag = (index: number) => {
  form.tags.splice(index, 1);
};

const addSpecification = () => {
  form.specifications.push({ key: '', value: '' });
};

const removeSpecification = (index: number) => {
  form.specifications.splice(index, 1);
};

// Rich text editor methods
const descriptionEditor = ref<HTMLElement | null>(null);

const formatText = (command: string) => {
  document.execCommand(command, false, undefined);
  // Keep focus on the editor
  if (descriptionEditor.value) {
    descriptionEditor.value.focus();
  }
};

const onEditorFocus = () => {
  // Clear placeholder content when focused if empty
  if (descriptionEditor.value && descriptionEditor.value.textContent?.trim() === '') {
    descriptionEditor.value.innerHTML = '';
  }
};

const onDescriptionChange = () => {
  if (descriptionEditor.value) {
    // Get the HTML content and store it in the form
    let content = descriptionEditor.value.innerHTML;

    // Clean up empty paragraphs and unnecessary HTML
    content = content
      .replace(/<p><br><\/p>/g, '<br>')
      .replace(/<p><\/p>/g, '')
      .replace(/^<br>/, '') // Remove leading breaks
      .replace(/<br>$/, '') // Remove trailing breaks
      .replace(/^<div><br><\/div>$/, '') // Remove empty div with br
      .replace(/^<div><\/div>$/, ''); // Remove empty div

    // If content is just whitespace or empty tags, clear it
    if (content.replace(/<[^>]*>/g, '').trim() === '') {
      content = '';
    }

    form.description = content;
  }
};

const loadInventoryInfo = async (shopifyVariantId: string) => {
  try {
    const inventoryInfo = await productStore.getInventoryInfo(shopifyVariantId);
    if (inventoryInfo) {
      selectedInventoryProduct.value = inventoryInfo;

      // If we're editing an existing product, keep the current form stock value
      // (don't sync from inventory service as stock management is handled by Firebase functions)
    }
  } catch {
    // Error loading inventory info - will show sync button in UI
  }
};

// ============================================================================
// SHOPIFY PRODUCT SEARCH FUNCTIONS
// ============================================================================

/**
 * Search Shopify products via API Gateway
 * Sends query to: API Gateway → Shopify Sync Service → Shopify GraphQL API
 */
const searchShopifyProducts = async () => {
  if (!shopifySearchQuery.value.trim()) {
    shopifySearchError.value = t('management.enterSearch');
    return;
  }

  shopifySearchLoading.value = true;
  shopifySearchError.value = '';
  shopifySearchResults.value = [];

  try {
    const API_URL = import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:8787';

    // Build query params
    const params = new URLSearchParams({
      query: shopifySearchQuery.value.trim(),
      limit: '20',
    });

    const response = await fetch(`${API_URL}/api/shopify/shopify/products?${params}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authStore.accessToken}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Search failed: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();

    if (result.success && result.data) {
      shopifySearchResults.value = result.data;

      if (result.data.length === 0) {
        shopifySearchError.value = t('management.noProducts');
      }
    } else {
      shopifySearchError.value = result.error || t('management.searchFailed');
    }
  } catch (error: any) {
    shopifySearchError.value = error.message || t('management.searchFailed');
  } finally {
    shopifySearchLoading.value = false;
  }
};

/**
 * Select a Shopify variant with a specific location
 */
const selectShopifyVariantWithLocation = (variant: any, location: any) => {
  // Extract numeric IDs from Shopify GID format
  form.shopify_product_id = extractShopifyId(variant.productId);
  form.shopify_variant_id = extractShopifyId(variant.id);
  form.shopify_inventory_item_id = extractShopifyId(variant.inventoryItemId);
  form.shopify_location_id = extractShopifyId(location.locationId);

  // Capture stock from selected location (read-only display)
  shopifyTotalStock.value = location.available || 0;

  // Enable inventory linking when Shopify product is linked
  enableInventoryLinking.value = true;

  // Clear search results
  shopifySearchResults.value = [];
  shopifySearchQuery.value = '';
};

/**
 * Select a Shopify variant and populate form fields
 * Extracts numeric IDs from Shopify GID format
 */
const selectShopifyVariant = (variant: any) => {
  // Extract numeric IDs from Shopify GID format
  form.shopify_product_id = extractShopifyId(variant.productId);
  form.shopify_variant_id = extractShopifyId(variant.id);
  form.shopify_inventory_item_id = extractShopifyId(variant.inventoryItemId);
  form.shopify_location_id = variant.locationId ? extractShopifyId(variant.locationId) : '';

  // Capture total stock from Shopify (read-only display)
  shopifyTotalStock.value = variant.inventoryQuantity || 0;

  // Enable inventory linking when Shopify product is linked
  enableInventoryLinking.value = true;

  // Clear search results
  shopifySearchResults.value = [];
  shopifySearchQuery.value = '';
};

/**
 * Extract numeric ID from Shopify GID format
 * Examples:
 * - "gid://shopify/ProductVariant/123" → "123"
 * - "123" → "123"
 */
const extractShopifyId = (gid: string): string => {
  if (!gid) return '';
  if (gid.startsWith('gid://')) {
    return gid.split('/').pop() || gid;
  }
  return gid;
};

/**
 * Delink Shopify product - removes all Shopify variant/product IDs
 */
const delinkShopifyProduct = () => {
  form.shopify_product_id = '';
  form.shopify_variant_id = '';
  form.shopify_inventory_item_id = '';
  form.shopify_location_id = '';

  // Transfer current Shopify stock as initial standalone stock
  standaloneStock.total_stock = shopifyTotalStock.value || 0;

  // Reset Shopify stock display
  shopifyTotalStock.value = 0;

  // Disable inventory linking when Shopify product is delinked
  enableInventoryLinking.value = false;
};

const submitForm = async () => {
  if (loading.value || uploading.value) return;
  saveFailed.value = false;
  loading.value = true;

  try {
    // Filter out empty specifications and tags
    const cleanedSpecs = form.specifications.filter((spec) => spec.key.trim() && spec.value.trim());
    const cleanedTags = form.tags.filter((tag) => tag.trim());

    // Build product data object using snake_case field names (backend format)
    const productData: any = {
      name: form.name,
      description: form.description,
      price: form.price,
      category_id: form.category_id,
      specifications: cleanedSpecs,
      tags: cleanedTags,
      coming_soon: form.coming_soon,
    };

    // Only include images if:
    // 1. This is a new product (always include images)
    // 2. OR images were explicitly modified by the user
    if (!props.product || imagesModified.value) {
      productData.image_url = form.images[0] || '';
      productData.images = form.images;
    }

    if (!props.erpManagedStock) {
      if (enableInventoryLinking.value && form.shopify_variant_id) {
        productData.shopify_product_id = form.shopify_product_id;
        productData.shopify_variant_id = form.shopify_variant_id;
        productData.shopify_inventory_item_id = form.shopify_inventory_item_id;
        productData.shopify_location_id = form.shopify_location_id;
        productData.stock = shopifyTotalStock.value;
      } else {
        productData.stock = standaloneStock.total_stock;
      }
    }

    // Only add optional fields if they have meaningful values
    if (form.original_price > 0) {
      productData.original_price = form.original_price;
    }
    if (form.brand.trim()) productData.brand = form.brand;
    if (form.part_number.trim()) productData.part_number = form.part_number;
    if (form.b2b_sku.trim()) productData.b2b_sku = form.b2b_sku; // Custom B2B SKU
    if (form.unit.trim()) productData.unit = form.unit;
    if (form.min_order_quantity > 1) productData.min_order_quantity = form.min_order_quantity;
    if (form.max_order_quantity && form.max_order_quantity > 1)
      productData.max_order_quantity = form.max_order_quantity;
    if (form.weight && form.weight > 0) productData.weight = form.weight;

    // Clean up dimensions if any dimension is greater than 0
    if (form.dimensions.length > 0 || form.dimensions.width > 0 || form.dimensions.height > 0) {
      productData.dimensions = form.dimensions;
    }

    if (props.product) {
      // Update existing product
      await productStore.updateProduct(props.product.id, productData);
    } else {
      // Add new product
      await productStore.addProduct(productData);
    }

    emit('save');
  } catch {
    saveFailed.value = true;
  } finally {
    loading.value = false;
  }
};
</script>

<style scoped>
/* Rich text editor styles */
[contenteditable]:empty::before {
  content: attr(placeholder);
  color: #9ca3af;
}

[contenteditable]:focus::before {
  content: none;
}

/* Basic formatting styles for the rich text content */
[contenteditable] strong {
  font-weight: bold;
}

[contenteditable] em {
  font-style: italic;
}

[contenteditable] u {
  text-decoration: underline;
}

[contenteditable] ul {
  margin: 1rem 0;
  padding-left: 2rem;
}

[contenteditable] li {
  margin: 0.25rem 0;
}
</style>
