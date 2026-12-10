<template>
  <div class="checkout">
    <div class="max-w-6xl mx-auto">
      <!-- Header -->
      <div class="mb-6">
        <h1
          class="text-2xl font-semibold tracking-tight text-secondary-900">
          {{ $t('checkout.title') }}
        </h1>
        <p v-if="cartStore.item_count > 0" class="text-secondary-600 mt-1.5 text-sm">{{ $t('accountUi.shippingInfo') }}</p>
      </div>

      <!-- Empty Cart State -->
      <div v-if="cartStore.item_count === 0" class="rounded-xl border border-secondary-200 bg-white px-5 py-14 text-center">
        <svg class="w-12 h-12 sm:w-16 sm:h-16 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor"
          viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M3 3h2l.4 2M7 13h10l4-8H5.4m0 0L7 13m0 0l-1.5 6M7 13l-1.5 6m0 0h9m0 0l1.5-6M7 13h10" />
        </svg>
        <h3 class="text-base sm:text-lg font-medium text-gray-900 mb-2">
          {{ $t('checkout.emptyCart.title') }}
        </h3>
        <p class="text-sm sm:text-base text-gray-500 mb-6">
          {{ $t('checkout.emptyCart.message') }}
        </p>
        <router-link to="/products"
          class="inline-flex min-h-11 items-center rounded-lg bg-primary-700 px-5 py-2 text-sm font-semibold text-white hover:bg-primary-800">
          {{ $t('checkout.emptyCart.browseProducts') }}
        </router-link>
      </div>

      <!-- Checkout Form -->
      <div v-else class="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-5 lg:gap-6">
        <!-- Left Column - Forms -->
        <div class="min-w-0 lg:col-span-3">
          <!-- Shipping Address -->
          <div class="rounded-xl border border-secondary-200 bg-white p-4 sm:p-6">
            <!-- Form Header with Progress -->
            <div
              class="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-4 pb-4 border-b border-secondary-200 gap-2">
              <div>
                <h2 class="flex items-center text-lg font-semibold tracking-tight text-secondary-900">
                  <svg class="w-5 h-5 mr-2 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                      d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                  </svg>
                  {{ $t('checkout.shipping.title') }}
                </h2>
              </div>
              <div v-if="isAutoFilled"
                class="flex items-center text-success-700">
                <svg class="w-4 h-4 mr-1.5 text-success-600" fill="currentColor" viewBox="0 0 20 20">
                  <path fill-rule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clip-rule="evenodd" />
                </svg>
                <span class="text-xs font-medium text-success-700">{{
                  $t('checkout.shipping.prefilled')
                  }}</span>
              </div>
            </div>

            <!-- Auto-fill Actions -->
            <div v-if="authStore.userProfile"
              class="mb-5 rounded-lg bg-primary-50 p-3">
              <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div class="flex items-start sm:items-center">
                  <svg class="flex-shrink-0 w-4 h-4 sm:w-5 sm:h-5 text-primary-500 mt-0.5 sm:mt-0" fill="currentColor"
                    viewBox="0 0 20 20">
                    <path fill-rule="evenodd"
                      d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                      clip-rule="evenodd" />
                  </svg>
                  <div class="ml-2 sm:ml-3">
                    <p class="text-xs sm:text-sm text-primary-800">
                      {{ $t('accountUi.review') }}
                    </p>
                  </div>
                </div>
                <button class="min-h-9 text-left text-sm font-medium text-primary-700 underline-offset-2 hover:underline"
                  @click="resetToProfileData">
                  {{ $t('accountUi.useProfile') }}
                </button>
              </div>
            </div>

            <form class="space-y-6" @submit.prevent="handleSubmit">
              <!-- Section 1: Company Information -->
              <div class="grid min-w-0 gap-4 sm:grid-cols-2">
                <div class="flex items-center gap-2 pb-2 border-b border-secondary-200 sm:col-span-2">
                  <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                      d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                  <h3 class="text-sm font-semibold text-secondary-900">
                    {{ $t('accountUi.company') }}
                  </h3>
                </div>

                <!-- Company -->
                <div>
                  <label for="shipping-company" class="mb-1.5 block text-sm font-medium text-secondary-800">
                    {{ $t('checkout.shipping.companyName') }}
                  </label>
                  <input id="shipping-company" v-model="form.shippingAddress.company" autocomplete="shipping organization" type="text" required class="w-full min-h-11 scroll-mt-36 rounded-lg border px-3 py-2 text-base focus:border-primary-500 focus:ring-2 focus:ring-primary-100 border-secondary-300 bg-white user-invalid:border-danger-500" :placeholder="$t('checkout.shipping.companyPlaceholder')" />
                </div>

                <!-- Contact Person -->
                <div>
                  <label for="shipping-contact_person" class="mb-1.5 block text-sm font-medium text-secondary-800">
                    {{ $t('checkout.shipping.contactPerson') }}
                  </label>
                  <input id="shipping-contact_person" v-model="form.shippingAddress.contact_person" autocomplete="shipping name" type="text" required class="w-full min-h-11 scroll-mt-36 rounded-lg border px-3 py-2 text-base focus:border-primary-500 focus:ring-2 focus:ring-primary-100 border-secondary-300 bg-white user-invalid:border-danger-500" :placeholder="$t('checkout.shipping.contactPlaceholder')" />
                </div>
              </div>

              <!-- Section 2: Delivery Address -->
              <div class="space-y-3 sm:space-y-4">
                <div class="flex items-center gap-2 pb-2 border-b border-gray-200">
                  <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                      d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                      d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  <h3 class="text-sm font-semibold text-secondary-900">
                    {{ $t('orders.shippingAddress') }}
                  </h3>
                </div>

                <!-- Street Address -->
                <div>
                  <label for="shipping-street" class="mb-1.5 block text-sm font-medium text-secondary-800">
                    {{ $t('checkout.shipping.streetAddress') }}
                  </label>
                  <input id="shipping-street" v-model="form.shippingAddress.street" autocomplete="shipping address-line1" type="text" required class="w-full min-h-11 scroll-mt-36 rounded-lg border px-3 py-2 text-base focus:border-primary-500 focus:ring-2 focus:ring-primary-100 border-secondary-300 bg-white user-invalid:border-danger-500" :placeholder="$t('accountUi.street')" />
                </div>

                <!-- City, State, Zip -->
                <div class="grid min-w-0 grid-cols-1 gap-3 min-[370px]:grid-cols-3 sm:gap-4">
                  <div class="min-w-0 min-[370px]:col-span-2">
                    <label for="shipping-city" class="mb-1.5 block text-sm font-medium text-secondary-800">
                      {{ $t('checkout.shipping.city') }}
                      </label>
                    <input id="shipping-city" v-model="form.shippingAddress.city" autocomplete="shipping address-level2" type="text" required class="w-full min-h-11 scroll-mt-36 rounded-lg border px-3 py-2 text-base focus:border-primary-500 focus:ring-2 focus:ring-primary-100 border-secondary-300 bg-white user-invalid:border-danger-500" :placeholder="$t('checkout.shipping.cityPlaceholder')" />
                  </div>
                  <div>
                    <label for="shipping-zip_code" class="mb-1.5 block text-sm font-medium text-secondary-800">
                      {{ $t('checkout.shipping.zip') }}
                      </label>
                    <input id="shipping-zip_code" v-model="form.shippingAddress.zip_code" autocomplete="shipping postal-code" type="text" required class="w-full min-h-11 scroll-mt-36 rounded-lg border px-3 py-2 text-base focus:border-primary-500 focus:ring-2 focus:ring-primary-100 border-secondary-300 bg-white user-invalid:border-danger-500" :placeholder="$t('checkout.shipping.zipPlaceholder')" />
                  </div>
                </div>

                <!-- Country -->
                <div>
                  <label for="shipping-country" class="mb-1.5 block text-sm font-medium text-secondary-800">
                    {{ $t('checkout.shipping.country') }}
                  </label>
                  <select id="shipping-country" v-model="form.shippingAddress.country" autocomplete="shipping country" required class="w-full min-h-11 scroll-mt-36 rounded-lg border px-3 py-2 text-base focus:border-primary-500 focus:ring-2 focus:ring-primary-100 border-secondary-300 bg-white user-invalid:border-danger-500">
                    <option value="">{{ $t('checkout.shipping.selectCountry') }}</option>
                    <option value="NL">{{ $t('checkout.countries.NL') }}</option>
                    <option value="BE">{{ $t('checkout.countries.BE') }}</option>
                    <option value="DE">{{ $t('checkout.countries.DE') }}</option>
                    <option value="FR">{{ $t('checkout.countries.FR') }}</option>
                    <option value="GB">{{ $t('checkout.countries.GB') }}</option>
                    <option value="ES">{{ $t('checkout.countries.ES') }}</option>
                    <option value="IT">{{ $t('checkout.countries.IT') }}</option>
                    <option value="AT">{{ $t('checkout.countries.AT') }}</option>
                    <option value="CH">{{ $t('checkout.countries.CH') }}</option>
                    <option value="US">{{ $t('checkout.countries.US') }}</option>
                  </select>
                </div>

                <!-- Phone -->
                <div>
                  <label for="shipping-phone" class="mb-1.5 block text-sm font-medium text-secondary-800">
                    {{ $t('checkout.shipping.phone') }}
                    <span class="text-secondary-600 text-xs font-normal ml-1">{{ $t('auth.phoneOptional') }}</span>
                  </label>
                  <input id="shipping-phone" v-model="form.shippingAddress.phone" autocomplete="shipping tel" type="tel" class="w-full min-h-11 scroll-mt-36 rounded-lg border px-3 py-2 text-base focus:border-primary-500 focus:ring-2 focus:ring-primary-100 border-secondary-300 bg-white user-invalid:border-danger-500" :placeholder="$t('checkout.shipping.phonePlaceholder')" />
                </div>
              </div>

              <!-- Section 3: Additional Information -->
              <div>
                <div class="sr-only">
                  <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                      d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                  </svg>
                  <h3 class="text-sm font-semibold text-secondary-900">
                    {{ $t('orders.orderNotes') }}
                  </h3>
                </div>

                <!-- Order Notes -->
                <div>
                  <label for="shipping-notes" class="mb-1.5 block text-sm font-medium text-secondary-800">
                    {{ $t('checkout.shipping.notes') }}
                  </label>
                  <textarea id="shipping-notes" v-model="form.notes" rows="3"
                    class="w-full scroll-mt-36 rounded-lg border border-secondary-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
                    :placeholder="$t('checkout.shipping.notesPlaceholder')"></textarea>
                </div>
              </div>
            </form>
          </div>
        </div>

        <!-- Right Column - Order Summary (Wider) -->
        <div class="min-w-0 lg:col-span-2">
          <div
            class="rounded-xl border border-secondary-200 bg-white p-4 sm:p-6">
            <!-- Summary Header with Stats -->
            <div
              class="flex flex-wrap items-center justify-between mb-4 pb-3 border-b border-secondary-200 gap-3">
              <h2 class="text-lg font-semibold tracking-tight text-secondary-900">
                {{ $t('checkout.summary.title') }}
              </h2>
              <div class="flex items-center gap-2 sm:gap-3">
                <!-- Toggle Button -->
                <button
                  class="inline-flex min-h-10 items-center rounded-lg px-2 py-1.5 text-primary-700 hover:bg-primary-50"
                  :aria-expanded="showCartItems" @click="toggleCartItems">
                  <svg :class="[
                    'w-4 h-4 mr-1.5 transition-transform',
                    showCartItems ? 'rotate-180' : '',
                  ]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                  </svg>
                  <span aria-hidden="true" class="text-sm font-semibold tabular-nums sm:hidden">{{ cartStore.item_count }}</span>
                  <span class="sr-only text-sm font-medium sm:not-sr-only">{{ $t(showCartItems ? 'accountUi.hideItems' : 'accountUi.showItems') }}</span>
                </button>
              </div>
            </div>

            <!-- Collapsible Order Items -->
            <Transition name="expand-cart">
              <div v-if="showCartItems" class="mb-5">
                <div
                  class="max-h-[min(29rem,60dvh)] divide-y divide-secondary-200 overflow-y-auto px-1">
                  <div v-for="item in cartStore.items" :key="item.product_id"
                    class="flex min-w-0 items-start gap-3 py-3">
                    <div
                      class="size-14 shrink-0 overflow-hidden rounded-lg border border-secondary-200 bg-white sm:size-16">
                      <img v-if="item.product.image_url" :src="item.product.image_url" :alt="item.product.name"
                        class="size-full object-contain" />
                      <div v-else class="w-full h-full flex items-center justify-center">
                        <svg class="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                      </div>
                    </div>
                    <div class="flex-1 min-w-0">
                      <p class="mb-1.5 text-sm font-medium leading-snug text-secondary-900 [overflow-wrap:anywhere]">
                        {{ item.product.name }}
                      </p>
                      <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <!-- Inline Quantity Editor -->
                          <div class="inline-flex items-center rounded-lg border border-secondary-300 bg-white">
                            <button :aria-label="$t('accountUi.decrease', {name: item.product.name})" :disabled="item.quantity <= (item.product.min_order_quantity || 1)"
                              class="size-9 rounded-lg text-lg text-primary-700 hover:bg-primary-50 disabled:opacity-30"
                              @click="decreaseQuantity(item.product_id, item.quantity)">
                              −
                            </button>
                            <input :aria-label="$t('accountUi.quantity', {name: item.product.name})" inputmode="numeric" :value="item.quantity" type="number" :min="item.product.min_order_quantity || 1"
                              class="h-9 w-12 border-x border-secondary-200 text-center text-base font-medium tabular-nums sm:text-sm"
                              @change="updateQuantity(item.product_id, $event)" />
                            <button :aria-label="$t('accountUi.increase', {name: item.product.name})" :disabled="item.quantity >= (item.product.max_order_quantity || 999)"
                              class="size-9 rounded-lg text-lg text-primary-700 hover:bg-primary-50 disabled:opacity-30"
                              @click="increaseQuantity(item.product_id, item.quantity)">
                              +
                            </button>
                          </div>
                          <span class="text-xs text-secondary-600">×</span>
                          <span class="text-xs text-secondary-600">{{ formatPrice(item.price)
                            }}</span>
                        </div>
                        <div class="flex flex-1 items-center justify-between gap-2 sm:gap-3">
                          <span class="text-sm font-semibold tabular-nums text-secondary-900">{{ formatPrice(item.price *
                            item.quantity) }}</span>
                          <button
                            class="grid size-10 shrink-0 place-items-center rounded-lg text-secondary-500 hover:bg-danger-50 hover:text-danger-700"
                            :aria-label="$t('accountUi.remove', {name:item.product.name})" :title="$t('accountUi.remove', {name:item.product.name})" @click="removeItem(item.product_id)">
                            <svg class="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </div>
                      <p v-if="item.product.b2b_sku || item.product.part_number"
                        class="mt-1 break-all text-xs text-secondary-600">
                        {{ $t('cart.sku', {sku: item.product.b2b_sku || item.product.part_number}) }}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </Transition>

            <p v-if="nativeCheckout && !quote" role="status" class="mb-4 rounded-lg bg-primary-50 p-3 text-sm leading-6 text-primary-800">
              {{ $t('checkout.quote.' + (quoteError || (form.shippingAddress.country ? 'loading' : 'country'))) }}
              <button v-if="quoteError === 'unavailable'" type="button" class="ml-1 underline" @click="quoteRefresh++">{{ $t('checkout.quote.retry') }}</button>
            </p>
            <div v-if="quoteReady"
              class="mb-5 space-y-2 rounded-lg bg-secondary-50 p-4 tabular-nums">
              <div class="flex justify-between gap-3 text-sm">
                <span class="text-gray-700 font-medium">{{
                  $t('checkout.summary.subtotal', {
                    count: cartStore.item_count,
                  })
                }}</span>
                <span class="text-gray-900 font-semibold">{{ formatPrice(subtotal) }}</span>
              </div>
              <div class="flex justify-between gap-3 text-sm">
                <span class="text-gray-700 font-medium">{{
                  $t('checkout.summary.shipping', {
                    weight: $n(nativeCheckout && quote ? quote.shipping_grams / 1000 : cartStore.total_weight, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
                  })
                }}</span>
                <span class="text-right font-semibold text-gray-900">
                  <span v-if="nativeCheckout && quote && quote.parcel_count > 1" class="block text-xs font-normal">
                    {{ $t('checkout.quote.parcels', { count: quote.parcel_count }) }} × {{ formatPrice(shipping / quote.parcel_count) }}
                  </span>
                  {{ formatPrice(shipping) }}
                </span>
              </div>
              <div v-if="nativeCheckout ? tax > 0 : cartStore.should_show_vat" class="flex justify-between gap-3 text-sm">
                <span class="text-gray-700 font-medium">{{ $t('checkout.summary.vat') }}</span>
                <span class="text-gray-900 font-semibold">{{ formatPrice(tax) }}</span>
              </div>
              <hr class="border-secondary-200" />
              <div class="flex justify-between gap-3 pt-1 text-lg font-semibold">
                <span class="text-gray-900">{{ $t('checkout.summary.total') }}</span>
                <span class="text-secondary-900">{{
                  formatPrice(total) }}</span>
              </div>
            </div>

            <!-- Payment Info -->
            <div class="mb-4">
              <div class="flex">
                <svg class="flex-shrink-0 w-5 h-5 text-primary-600" fill="currentColor" viewBox="0 0 20 20">
                  <path fill-rule="evenodd"
                    d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                    clip-rule="evenodd" />
                </svg>
                <div class="ml-3">
                  <h4 class="text-sm font-medium text-secondary-900">
                    {{ $t('checkout.summary.invoicePayment') }}
                  </h4>
                  <p class="text-sm text-secondary-600 mt-1">
                    {{ $t('checkout.summary.invoiceMessage') }}
                  </p>
                </div>
              </div>
            </div>

            <!-- Invoice Language Selection -->
            <div class="mb-5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <svg class="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                      d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
                  </svg>
                  <span class="text-sm font-medium text-gray-700">{{
                    $t('checkout.invoiceLanguage.label')
                    }}</span>
                </div>
                <select v-model="invoiceLanguage" :aria-label="$t('checkout.invoiceLanguage.label')" aria-describedby="invoice-hint"
                  class="min-h-10 rounded-lg border border-secondary-300 bg-white px-3 py-2 text-sm">
                  <option value="nl">Nederlands</option>
                  <option value="fr">Français</option>
                  <option value="de">Deutsch</option>
                  <option value="en">English</option>
                </select>
              </div>
              <p id="invoice-hint" class="text-xs text-secondary-600 mt-2 ml-7">
                {{ $t('checkout.invoiceLanguage.hint') }}
              </p>
            </div>

            <!-- Submit Button -->
            <button :disabled="!isFormValid || !quoteReady || orderStore.isLoading || cartStore.item_count === 0" :class="[
              'flex min-h-12 w-full items-center justify-center rounded-lg px-4 py-3 text-sm font-semibold',
              isFormValid && quoteReady && !orderStore.isLoading && cartStore.item_count > 0
                ? 'bg-primary-700 text-white hover:bg-primary-800'
                : 'bg-secondary-200 text-secondary-600 cursor-not-allowed',
            ]" @click="handleSubmit">
              <svg v-if="orderStore.isLoading" class="animate-spin -ml-1 mr-3 h-5 w-5 text-white" fill="none"
                viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z">
                </path>
              </svg>
              <span v-if="orderStore.isLoading">{{ $t('checkout.summary.creatingInvoice') }}</span>
              <span v-else>{{ $t('checkout.summary.placeOrder') }}</span>
            </button>

            <!-- Validation Message -->
            <div v-if="!isFormValid && !orderStore.isLoading"
              class="mt-3 p-3 bg-orange-50 border border-orange-200 rounded-md">
              <div class="flex">
                <svg class="flex-shrink-0 w-5 h-5 text-orange-400" fill="currentColor" viewBox="0 0 20 20">
                  <path fill-rule="evenodd"
                    d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                    clip-rule="evenodd" />
                </svg>
                <div class="ml-3">
                  <p class="text-sm text-orange-800">
                    {{ $t('checkout.validation.fillRequired') }}
                  </p>
                </div>
              </div>
            </div>

            <!-- Error Message -->
            <div v-if="orderStore.error" role="alert" class="mt-4 p-3 bg-red-50 border border-red-200 rounded-md">
              <p class="text-sm text-red-600">{{ orderStore.error }}</p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Success Modal -->
    <div v-if="showSuccessModal" role="dialog" aria-modal="true" aria-labelledby="checkout-confirmation" class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto">
      <!-- Backdrop -->
      <div class="fixed inset-0 bg-primary-900/45" aria-hidden="true"></div>

      <!-- Modal Panel -->
      <div
        class="relative inline-block align-bottom bg-white rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full z-10">
        <div class="bg-white px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
          <div class="sm:flex sm:items-start">
            <div
              class="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-green-100 sm:mx-0 sm:h-10 sm:w-10">
              <svg class="h-6 w-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div class="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
              <h3 id="checkout-confirmation" class="text-lg leading-6 font-medium text-gray-900">
                {{ $t('checkout.success.title') }}
              </h3>
              <div class="mt-2">
                <p class="text-sm text-gray-500">
                  {{ $t('checkout.success.message') }}
                </p>
              </div>
            </div>
          </div>
        </div>
        <div class="bg-gray-50 px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse">
          <a v-if="invoiceUrl" :href="invoiceUrl" target="_blank" rel="noopener noreferrer"
            class="w-full inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-primary-700 text-base font-medium text-white hover:bg-primary-800 sm:ml-3 sm:w-auto sm:text-sm">
            {{ $t('checkout.success.viewInvoice') }}
          </a>
          <button
            class="mt-3 w-full inline-flex justify-center rounded-md border border-gray-300 shadow-sm px-4 py-2 bg-white text-base font-medium text-gray-700 hover:bg-gray-50 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
            @click="closeSuccessModal">
            {{ $t('checkout.success.continueShopping') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { usePriceFormatter } from '@/utils/price';
import { ref, computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useCartStore } from '../stores/cart';
import { useOrderStore } from '../stores/orders';
import { useAuthStore } from '../stores/auth';
import type { ShippingAddress } from '../types';

const router = useRouter();
const cartStore = useCartStore();
const orderStore = useOrderStore();
const authStore = useAuthStore();

const showSuccessModal = ref(false);
const invoiceUrl = ref('');
const isAutoFilled = ref(false);
const showCartItems = ref(true); // Show cart items by default

// Invoice language - defaults to user's current language setting
const invoiceLanguage = ref(localStorage.getItem('language') || 'nl');

// Form data
const form = ref({
  shippingAddress: {
    company: '',
    contact_person: '',
    street: '',
    city: '',
    state: '',
    zip_code: '',
    country: '',
    phone: '',
  } as ShippingAddress,
  notes: '',
});

const nativeCheckout = import.meta.env.VITE_ERP_CATALOG_ENABLED === 'true';
type Totals = { subtotal_cents: number; tax_cents: number; shipping_cents: number; total_cents: number; shipping_grams: number; parcel_count: number };
const quote = ref<Totals>();
const quoteError = ref('');
const quoteRefresh = ref(0);
const quoteReady = computed(() => !nativeCheckout || !!quote.value);
const subtotal = computed(() => nativeCheckout ? (quote.value?.subtotal_cents ?? 0) / 100 : cartStore.subtotal);
const shipping = computed(() => nativeCheckout ? (quote.value?.shipping_cents ?? 0) / 100 : cartStore.shipping_cost);
const tax = computed(() => nativeCheckout ? (quote.value?.tax_cents ?? 0) / 100 : cartStore.tax);
const total = computed(() => nativeCheckout ? (quote.value?.total_cents ?? 0) / 100 : cartStore.grand_total);
const quoteRequest = computed(() => ({
  country: form.value.shippingAddress.country,
  zip_code: form.value.shippingAddress.zip_code?.trim() || '',
  lines: cartStore.items.map(item => ({product: item.product_id, price: item.product.stripe_price_id, quantity: item.quantity})),
}));
if (nativeCheckout) {
  watch([quoteRequest, quoteRefresh], ([body], _, onCleanup) => {
    quote.value = undefined;
    quoteError.value = '';
    if (!body.country || !body.lines.length) return;
    if (body.country !== 'BE') { quoteError.value = 'destination'; return; }
    if (!/^[1-9][0-9]{3}$/.test(body.zip_code)) { quoteError.value = 'postcode'; return; }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const url = (import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:8787') + '/api/invoices/quote';
        const response = await authStore.authenticatedFetch(url, {method: 'POST', signal: controller.signal,
          headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)});
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          quoteError.value = result.code === 'shipping/manual' ? 'manual' : 'unavailable';
          return;
        }
        quote.value = result;
      } catch {
        if (!controller.signal.aborted) quoteError.value = 'unavailable';
      }
    }, 200);
    onCleanup(() => { clearTimeout(timer); controller.abort(); });
  }, {immediate:true, flush:'sync'});
}

// Country name to code mapping for dropdown compatibility
const countryNameToCode: Record<string, string> = {
  belgium: 'BE',
  nederland: 'NL',
  netherlands: 'NL',
  germany: 'DE',
  deutschland: 'DE',
  france: 'FR',
  frankrijk: 'FR',
  'united kingdom': 'GB',
  uk: 'GB',
  spain: 'ES',
  spanje: 'ES',
  españa: 'ES',
  italy: 'IT',
  italië: 'IT',
  italia: 'IT',
  austria: 'AT',
  österreich: 'AT',
  oostenrijk: 'AT',
  switzerland: 'CH',
  zwitserland: 'CH',
  schweiz: 'CH',
  suisse: 'CH',
  'united states': 'US',
  usa: 'US',
};

// Convert country name to code (handles both full names and codes)
const normalizeCountryCode = (country: string | undefined): string => {
  if (!country) return '';
  const upper = country.toUpperCase();
  // If already a valid 2-letter code, return it
  if (
    upper.length === 2 &&
    ['BE', 'NL', 'DE', 'FR', 'GB', 'ES', 'IT', 'AT', 'CH', 'US'].includes(upper)
  ) {
    return upper;
  }
  // Try to map from full name
  return countryNameToCode[country.toLowerCase()] || '';
};

// Function to fill form with user profile data
const fillFromProfile = () => {
  if (authStore.userProfile) {
    const profile = authStore.userProfile;

    // Pre-fill shipping address from user profile
    form.value.shippingAddress = {
      company: profile.company_name || '',
      contact_person: `${profile.first_name} ${profile.last_name}`.trim() || '',
      street:
        profile?.address_street && profile?.address_house_number
          ? `${profile.address_street} ${profile.address_house_number}`
          : profile?.address_street || '',
      city: profile?.address_city || '',
      state: '', // Not stored in profile, leave empty
      zip_code: profile?.address_postal_code || '',
      country: normalizeCountryCode(profile?.address_country ?? undefined),
      phone: profile.phone || '',
    };

    isAutoFilled.value = true;
  }
};

// Function to reset form to profile data
const resetToProfileData = () => {
  fillFromProfile();
};

// Cart management functions
const toggleCartItems = () => {
  showCartItems.value = !showCartItems.value;
};

const updateQuantity = (productId: string, event: Event) => {
  const target = event.target as HTMLInputElement;
  const newQuantity = parseInt(target.value);
  if (newQuantity > 0) {
    cartStore.updateQuantity(productId, newQuantity);
  }
};

const increaseQuantity = (productId: string, currentQuantity: number) => {
  cartStore.updateQuantity(productId, currentQuantity + 1);
};

const decreaseQuantity = (productId: string, currentQuantity: number) => {
  if (currentQuantity > 1) {
    cartStore.updateQuantity(productId, currentQuantity - 1);
  }
};

const removeItem = (productId: string) => {
  if (confirm('Remove this item from your cart?')) {
    cartStore.removeItem(productId);
  }
};

// Auto-fill form with user profile data on component mount
onMounted(() => {
  fillFromProfile();
});

// Enhanced form validation
const isFormValid = computed(() => {
  const addr = form.value.shippingAddress;
  return (
    addr.company?.trim() &&
    addr.contact_person?.trim() &&
    addr.street?.trim() &&
    addr.city?.trim() &&
    addr.zip_code?.trim() &&
    addr.country &&
    cartStore.item_count > 0
  );
});

const formatPrice = usePriceFormatter();

const handleSubmit = async () => {
  // Prevent submission if form is invalid
  if (!isFormValid.value || !quoteReady.value || orderStore.isLoading) {
    return;
  }

  orderStore.clearError();

  const result = await orderStore.createOrder(
    cartStore.items,
    form.value.shippingAddress,
    subtotal.value,
    tax.value,
    shipping.value,
    form.value.notes,
    invoiceLanguage.value // User's selected invoice language
  );

  if (result.success) {
    invoiceUrl.value = result.invoiceUrl || '';
    showSuccessModal.value = true;
    // Clear the cart after successful order
    cartStore.clearCart();
  }
};

const closeSuccessModal = () => {
  showSuccessModal.value = false;
  router.push('/products');
};
</script>

<style scoped>
input[type='number'] { appearance: textfield; }
input::-webkit-inner-spin-button, input::-webkit-outer-spin-button { appearance: none; margin: 0; }
</style>
