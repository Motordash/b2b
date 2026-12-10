<script setup lang="ts">
import { ref } from 'vue';
import { ChevronRightIcon, Squares2X2Icon } from '@heroicons/vue/24/outline';
import type { Category } from '../types/category';

defineProps<{ category: Category; subcategories: Category[] }>();
const failedImage = ref(false);
</script>

<template>
  <section
    class="min-w-0 rounded-xl border border-secondary-200 bg-white transition-colors hover:border-primary-300"
  >
    <RouterLink
      :to="{ name: 'CategoryProducts', params: { categoryId: category.id } }"
      class="group flex min-h-24 items-center gap-4 rounded-xl p-4"
    >
      <div
        class="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-primary-50"
      >
        <img
          v-if="category.image_url && !failedImage"
          :src="category.image_url"
          alt=""
          loading="lazy"
          class="size-16 bg-white object-contain"
          @error="failedImage = true"
        />
        <Squares2X2Icon v-else class="size-6 text-primary-600" aria-hidden="true" />
      </div>
      <div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <h2 class="font-semibold text-secondary-900 group-hover:text-primary-600">
          {{ category.name }}
        </h2>
        <p v-if="category.description" class="mt-1 line-clamp-2 text-sm text-secondary-600">
          {{ category.description }}
        </p>
      </div>
      <ChevronRightIcon aria-hidden="true" class="size-5 shrink-0 text-primary-500" />
    </RouterLink>

    <ul
      v-if="subcategories.length"
      class="mx-4 divide-y divide-secondary-100 border-t border-secondary-200 py-1"
    >
      <li v-for="item in subcategories" :key="item.id">
        <RouterLink
          :to="{ name: 'CategoryProducts', params: { categoryId: item.id } }"
          class="flex min-h-11 items-center justify-between gap-3 py-2 text-sm font-medium text-primary-700 hover:underline [overflow-wrap:anywhere]"
        >
          {{ item.name }}
          <ChevronRightIcon aria-hidden="true" class="size-4 shrink-0 text-secondary-400" />
        </RouterLink>
      </li>
    </ul>
  </section>
</template>
