import { flushPromises, enableAutoUnmount, DOMWrapper } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import Orders from '../components/admin/management/OrdersManagement.vue';
import ImageUpload from '../components/admin/ImageUpload.vue';
import Catalog from '../components/admin/management/ErpCatalogManagement.vue';
import Stock from '../components/admin/management/StockManagement.vue';
import Users from '../components/admin/management/UsersManagement.vue';
import Categories from '../components/admin/management/CategoriesManagement.vue';
import { mountWithPlugins } from './helpers';

const { request, users, categories } = vi.hoisted(() => ({
  request: vi.fn(),
  users: vi.fn(),
  categories: Array.from({ length: 26 }, (_, i) => ({
    id: String(i + 1),
    name: 'Category ' + (i + 1),
    is_active: Number(i !== 0),
    image_url: '/preview.jpg',
    sort_order: i + 1,
  })),
}));
vi.mock('../stores/auth', () => ({
  useAuthStore: () => ({ isAdmin: true, authenticatedFetch: request, getAllUsers: users }),
}));
vi.mock('../stores/categories', () => ({
  useCategoryStore: () => ({ categories, isLoading: false, fetchCategories: vi.fn() }),
}));
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => ({ query: {} }),
}));

enableAutoUnmount(afterEach);
afterEach(() => {
  vi.unstubAllGlobals();
  request.mockReset();
  users.mockReset();
});

const nextPage = '.admin-page-top button[aria-label="Next page"]';
const search = 'input[type="search"]';
const invoice = {
  id: 'id1',
  invoice_number: 'ORDER-1',
  status: 'confirmed',
  stripe_status: 'paid',
  created_at: '2026-12-10',
  total_amount: 20.57,
};
function pendingResponse() {
  let complete!: (value: Response) => void;
  const response = new Promise<Response>((resolve) => {
    complete = resolve;
  });
  return { response, complete };
}

it('uses the order page, size and filters together, including the full end date', async () => {
  const requests: URLSearchParams[] = [];
  request.mockImplementation(async (url: string) => {
    if (url.includes('/stats/summary')) return Response.json({ data: { overall: {} } });
    const params = new URL(url).searchParams;
    requests.push(params);
    const row = { ...invoice, invoice_number: 'ORDER-' + params.get('page') };
    return Response.json({ data: { invoices: [row], pagination: { total: 58 } } });
  });
  const screen = mountWithPlugins(Orders);
  await flushPromises();
  await screen.get(nextPage).trigger('click');
  await flushPromises();
  expect(screen.get('tbody').text()).toContain('ORDER-2');
  expect(screen.get('tbody').text()).toContain('€20.57');
  await screen.get('.admin-pagination button[aria-label="Page 3"]').trigger('click');
  await flushPromises();
  expect(requests[requests.length - 1]?.get('page')).toBe('3');
  await screen.get('.admin-pagination select').setValue('50');
  await flushPromises();
  expect(requests[requests.length - 1]?.get('limit')).toBe('50');
  expect(requests[requests.length - 1]?.get('page')).toBe('1');

  await screen.get(nextPage).trigger('click');
  await flushPromises();
  await screen.get('.admin-toolbar select').setValue('confirmed');
  await flushPromises();
  expect(requests[requests.length - 1]?.get('status')).toBe('confirmed');
  expect(requests[requests.length - 1]?.get('page')).toBe('1');
  const [from, until] = screen.findAll('input[type="date"]');
  await until!.setValue('2026-11-30');
  await flushPromises();
  expect(requests[requests.length - 1]?.get('date_to')).toBe('2026-11-30T23:59:59.999999');
  const count = requests.length;
  await from!.setValue('2026-12-05');
  expect(screen.find('[role="alert"]').exists()).toBe(true);
  expect(requests).toHaveLength(count);
  await screen.get('.admin-toolbar .admin-quiet').trigger('click');
  await flushPromises();
  expect(screen.find('[role="alert"]').exists()).toBe(false);
  expect(requests[requests.length - 1]?.has('date_to')).toBe(false);
});

it('cannot reopen a dismissed order when its details arrive late', async () => {
  const delayed = pendingResponse();
  request.mockImplementation(async (url: string) => {
    if (url.includes('/stats/summary')) return Response.json({ data: { overall: {} } });
    if (url.includes('/invoices?'))
      return Response.json({ data: { invoices: [invoice], pagination: { total: 1 } } });
    return delayed.response;
  });
  const screen = mountWithPlugins(Orders, { stubs: { Teleport: true } });
  await flushPromises();
  await screen.get('tbody button').trigger('click');
  await screen.get('dialog header button').trigger('click');
  delayed.complete(Response.json({ data: { invoice, items: [] } }));
  await flushPromises();
  expect(screen.find('dialog').exists()).toBe(false);
});

it('pages in ERP batches of 30, resets the offset and ignores superseded catalog responses', async () => {
  const requests: URLSearchParams[] = [];
  const delayed = pendingResponse();
  const product = { item_code: 'TP-1', price: 4, published: true, image_url: '/bad.jpg' };
  request.mockImplementation(async (url: string) => {
    if (url.endsWith('/categories')) return Response.json({ categories: [] });
    const params = new URL(url).searchParams;
    requests.push(params);
    if (params.get('q') === 'old') return delayed.response;
    const name = params.get('q') || 'Offset ' + params.get('offset');
    return Response.json({ products: [{ ...product, name }], total: 71 });
  });
  const screen = mountWithPlugins(Catalog);
  await flushPromises();
  await screen.get(nextPage).trigger('click');
  await flushPromises();
  expect(screen.get('tbody').text()).toContain('Offset 30');
  await screen.get('tbody img').trigger('error');
  expect(screen.find('tbody img').exists()).toBe(false);
  await screen.get(search).setValue('old');
  await vi.waitFor(() => expect(requests[requests.length - 1]?.get('q')).toBe('old'));
  expect(requests[requests.length - 1]?.get('offset')).toBe('0');
  await screen.get(search).setValue('  new search  ');
  await vi.waitFor(() => expect(screen.text()).toContain('new search'));
  delayed.complete(Response.json({ products: [{ ...product, name: 'Stale result' }], total: 1 }));
  await flushPromises();
  expect(screen.get('tbody').text()).toContain('new search');
  expect(screen.text()).not.toContain('Stale result');
  expect(requests.every((q) => q.get('published') === 'true')).toBe(true);
  expect(screen.find('.admin-toolbar select').exists()).toBe(false);
  expect(requests[requests.length - 1]?.get('q')).toBe('new search');
});

const b2c = {
  item_code: 'TP-00067',
  shopify_variant_id: '9087',
  revision: 'revision-1',
  published: false,
  name: 'Intake Manifold',
  price: 1.3,
  weight: 0.2,
  category_id: 'components',
  image_url: 'https://images.example/part.webp',
  images: [{ image_url: 'https://images.example/part.webp' }],
  description:
    '<p data-start="135">Suitable&nbsp;for Honda</p><ul><li>Gasket</li><li>Ring</li></ul><script>unsafe()</script>',
  specifications: [{ spec_key: 'Diameter', spec_value: '16 mm' }],
};
const listed = { ...b2c, name: 'Listed', published: true, item_code: 'TP-1' };

async function catalogScreen(saveStatus = 200) {
  const writes: Record<string, unknown>[] = [];
  const reads: URLSearchParams[] = [];
  request.mockImplementation(async (url: string, options: RequestInit = {}) => {
    if (url.endsWith('/api/images')) return fetch(url, options);
    if (url.endsWith('/categories'))
      return Response.json({ categories: [{ id: 'components', name: 'Onderdelen' }] });
    if (options.method === 'POST') {
      const body = JSON.parse(String(options.body));
      writes.push(body);
      return Response.json({ product: { ...b2c, ...body } }, { status: saveStatus });
    }
    const params = new URL(url).searchParams;
    reads.push(params);
    const products =
      params.get('published') === 'true'
        ? [listed, b2c] // A leaked unpublished row should never appear on the main screen.
        : [
            b2c,
            listed,
            { ...b2c, item_code: 'B2B-123', name: 'Local draft', shopify_variant_id: null },
          ];
    return Response.json({ products, total: products.length });
  });
  // Exercise the real teleported dialog so child file selections survive reactive updates.
  mountWithPlugins(Catalog, { locale: 'nl', attachTo: document.body });
  const screen = new DOMWrapper(document.body);
  await flushPromises();
  async function click(label: string) {
    const button = screen.findAll('button').find((b) => b.text().startsWith(label));
    expect(button, label).toBeDefined();
    await button!.trigger('click');
    await flushPromises();
  }
  return { screen, writes, reads, click };
}

it('separates B2B from B2C search, preserves the search on back and imports only the changed values', async () => {
  const { screen, writes, reads, click } = await catalogScreen();
  expect(screen.get('tbody').text()).toContain('TP-1');
  expect(screen.text()).not.toContain('TP-00067');
  await click('Voeg product toe');
  expect(screen.get('dialog').text()).toContain('Nieuw product');
  expect(reads).toHaveLength(1);
  await click('Importeren van B2C');
  expect(screen.get('dialog').text()).not.toContain('Listed');
  expect(screen.get('dialog').text()).not.toContain('Local draft');
  await screen.get('dialog input[type=search]').setValue('  TP-00067 ');
  await vi.waitFor(() => expect(reads[reads.length - 1]?.get('q')).toBe('TP-00067'));
  expect(reads[reads.length - 1]?.get('published')).toBe('false');
  expect(screen.get('dialog details').text()).toContain('Local draft');
  await click('Intake Manifold');
  expect((screen.get('textarea[name=description]').element as HTMLTextAreaElement).value).toBe(
    'Suitable for Honda\nGasket\nRing'
  );
  expect((screen.get('input[name=name]').element as HTMLInputElement).value).toBe(b2c.name);
  expect(screen.get('form img').attributes('src')).toBe(b2c.image_url);
  await click('Terug');
  expect((screen.get('dialog input[type=search]').element as HTMLInputElement).value.trim()).toBe(
    'TP-00067'
  );
  expect(writes).toHaveLength(0);
  await click('Intake Manifold');
  await screen.get('input[name=price]').setValue('2.35');
  await screen.get('form').trigger('submit');
  await flushPromises();
  expect(writes).toEqual([
    { item: b2c.item_code, revision: b2c.revision, published: true, price: 2.35 },
  ]);
  expect(reads[reads.length - 1]?.get('published')).toBe('true');
  expect(screen.find('dialog').exists()).toBe(false);
});

it('creates an independent B2B product only on submit and reuses its ID on retry', async () => {
  const { screen, writes, reads, click } = await catalogScreen(503);
  await click('Voeg product toe');
  await click('Nieuw product');
  expect(reads).toHaveLength(1);
  expect(writes).toHaveLength(0);
  expect(screen.get('[name=price]').attributes('required')).toBeDefined();
  await screen.get('[name=name]').setValue('Dealer pack');
  await screen.get('[name=price]').setValue('24.50');
  for (let i = 0; i < 2; i++) {
    await screen.get('form').trigger('submit');
    await flushPromises();
    expect(screen.get('[role=alert]').text()).toContain('Opslaan');
  }
  expect(writes).toHaveLength(2);
  expect(writes[0]).toMatchObject({
    request_id: expect.any(String),
    name: 'Dealer pack',
    published: true,
    price: 24.5,
  });
  expect(writes[0]).not.toHaveProperty('item');
  expect(writes[1]).toEqual(writes[0]);
});

function photoBrowser() {
  let id = 0;
  const released = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL() {
        return 'blob:test-' + ++id;
      }
      static revokeObjectURL = released;
    }
  );
  vi.stubGlobal(
    'Image',
    class {
      decode = async () => {};
    }
  );
  const send = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', send);
  return { send, released };
}

function uploadedImage(name: string) {
  return Response.json({
    data: {
      publicUrl: 'https://images.example/' + name,
    },
  });
}

async function selectFiles(
  screen: Awaited<ReturnType<typeof catalogScreen>>['screen'],
  ...files: File[]
) {
  const input = screen.get('dialog input[type=file]');
  Object.defineProperty(input.element, 'files', { value: files, configurable: true });
  await input.trigger('change');
  await flushPromises();
}

it('previews a file locally, uploads it on save, and retains existing photos behind the new cover', async () => {
  const { send, released } = photoBrowser();
  const { screen, writes, click } = await catalogScreen();
  await click('Listed');
  expect(screen.find('input[name=image_url]').exists()).toBe(false);
  const photo = new File(['photo'], 'private-name.webp', { type: 'image/webp' });
  await selectFiles(screen, photo);
  expect(screen.find('form img[src^="blob:"]').exists()).toBe(true);
  expect(send).not.toHaveBeenCalled();
  await screen.get('button[aria-pressed="false"]').trigger('click');
  await screen.get('[name=description]').setValue('A & B\n<important>');
  const pending = pendingResponse();
  send.mockReturnValueOnce(pending.response);
  await screen.get('form').trigger('submit');
  await flushPromises();
  expect(send).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    expect.stringMatching(/\/api\/images$/),
    expect.objectContaining({ method: 'POST', body: photo })
  );
  expect(screen.get('dialog [type=submit]').attributes('disabled')).toBeDefined();
  expect(writes).toHaveLength(0);
  pending.complete(uploadedImage('new.webp'));
  await flushPromises();
  expect(writes).toEqual([
    {
      item: listed.item_code,
      revision: listed.revision,
      image_url: 'https://images.example/new.webp',
      images: ['https://images.example/new.webp', b2c.image_url],
      description: 'A &amp; B<br>&lt;important&gt;',
    },
  ]);
  expect(released).toHaveBeenCalledWith('blob:test-1');
});

it('keeps the form open on a failed upload and retries only the missing photo', async () => {
  const { send } = photoBrowser();
  const { screen, writes, click } = await catalogScreen();
  await click('Voeg product toe');
  await click('Nieuw product');
  await screen.get('[name=name]').setValue('New product');
  await screen.get('[name=price]').setValue('14.50');
  await selectFiles(
    screen,
    ...['first.png', 'second.png'].map((name) => new File(['png'], name, { type: 'image/png' }))
  );
  send
    .mockResolvedValueOnce(uploadedImage('first.png'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  await screen.get('form').trigger('submit');
  await flushPromises();
  expect(screen.get('dialog [role=alert]').text()).toContain('Uploaden mislukt');
  expect(writes).toHaveLength(0);
  send.mockResolvedValueOnce(uploadedImage('retry.png')).mockResolvedValueOnce(new Response());
  await screen.get('form').trigger('submit');
  await flushPromises();
  expect(send).toHaveBeenCalledTimes(3);
  expect(writes[0]).toMatchObject({
    image_url: 'https://images.example/first.png',
    images: ['https://images.example/first.png', 'https://images.example/retry.png'],
  });
});

it('rejects unsupported and oversized files and never uploads a removed photo', async () => {
  const { send, released } = photoBrowser();
  const { screen, click, writes } = await catalogScreen();
  await click('Listed');
  await selectFiles(
    screen,
    new File(['a'], 'bad.svg', { type: 'image/svg+xml' }),
    new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' }),
    new File(['b'], 'good.jpg', { type: 'image/jpeg' })
  );
  expect(screen.get('dialog [role=alert]').text()).toContain('bad.svg');
  expect(screen.get('dialog [role=alert]').text()).toContain('big.jpg');
  expect(screen.findAll('form img[src^="blob:"]')).toHaveLength(1);
  await screen.get('button[aria-label="Afbeelding 2 verwijderen"]').trigger('click');
  expect(released).toHaveBeenCalledWith('blob:test-1');
  await screen.get('[name=price]').setValue('22.50');
  await screen.get('form').trigger('submit');
  await flushPromises();
  expect(send).not.toHaveBeenCalled();
  expect(writes).toEqual([{ item: listed.item_code, revision: listed.revision, price: 22.5 }]);
});

it('can unlist a product without overwriting its inherited data', async () => {
  const { screen, writes, click } = await catalogScreen();
  await click('Listed');
  await screen.get('input[type=checkbox]').setValue(false);
  expect(screen.get('dialog footer').text()).toContain('Verbergen op B2B');
  await screen.get('form').trigger('submit');
  await flushPromises();
  expect(writes).toEqual([{ item: 'TP-1', revision: 'revision-1', published: false }]);
});

it('keeps the private production preview read-only even for a keyboard submit', async () => {
  const root = document.createElement('div');
  const { send, released } = photoBrowser();
  root.id = 'app';
  root.setAttribute('data-portal-readonly', '');
  document.body.append(root);
  try {
    const { screen, writes, click } = await catalogScreen();
    await click('Voeg product toe');
    await click('Nieuw product');
    await selectFiles(screen, new File(['png'], 'private.png', { type: 'image/png' }));
    expect(screen.get('dialog [type=submit]').attributes('disabled')).toBeDefined();
    await screen.get('form').trigger('submit');
    await flushPromises();
    expect(writes).toHaveLength(0);
    await screen.get('dialog header button').trigger('click');
    expect(send).not.toHaveBeenCalled();
    expect(released).toHaveBeenCalledWith('blob:test-1');
  } finally {
    root.remove();
  }
});

it('returns to a valid ERP page when the last page disappears', async () => {
  const offsets: string[] = [];
  request.mockImplementation(async (url: string) => {
    if (url.endsWith('/categories')) return Response.json({ categories: [] });
    const offset = new URL(url).searchParams.get('offset')!;
    offsets.push(offset);
    return Response.json({
      products:
        offset === '60' ? [] : [{ item_code: 'TP-1', name: 'Product ' + offset, published: true }],
      total: offsets.length === 1 ? 61 : 60,
    });
  });
  const screen = mountWithPlugins(Catalog);
  await flushPromises();
  await screen.get('.admin-pagination button[aria-label="Page 3"]').trigger('click');
  await flushPromises();
  expect(offsets).toEqual(['0', '60', '30']);
  expect(screen.get('tbody').text()).toContain('Product 30');
  expect(screen.get(nextPage).attributes('disabled')).toBeDefined();
});

it('retries a failed cursor without skipping stock and clears the cursor on a new search', async () => {
  const cursors: string[] = [];
  request.mockImplementation(async (url: string) => {
    const params = new URL(url).searchParams;
    const after = params.get('after')!;
    cursors.push(after);
    if (cursors.length === 2) return new Response(null, { status: 503 });
    const item = after ? 'TP-2' : 'TP-1';
    return Response.json({
      items: [{ item, label: item, mode: 'SHARED', state: 'active', listed_b2b: true }],
      next: after ? null : 'cursor-1',
    });
  });
  const screen = mountWithPlugins(Stock);
  await flushPromises();
  const next = '.admin-page-top button[aria-label="Next"]';
  await screen.get(next).trigger('click');
  await flushPromises();
  await screen.get('[role="alert"] button').trigger('click');
  await flushPromises();
  expect(cursors).toEqual(['', 'cursor-1', 'cursor-1']);
  expect(screen.get('tbody').text()).toContain('TP-2');
  expect(screen.get(next).attributes('disabled')).toBeDefined();
  await screen.get('.admin-pagination button[aria-label="Previous"]').trigger('click');
  await flushPromises();
  expect(screen.get('tbody').text()).toContain('TP-1');
  await screen.get(next).trigger('click');
  await flushPromises();
  await screen.get(search).setValue('TP-1');
  await vi.waitFor(() => expect(cursors[cursors.length - 1]).toBe(''));
  expect(screen.get('tbody').text()).toContain('TP-1');
});

it('includes matching stock beyond the first 100 products in the legacy view', async () => {
  const offsets: string[] = [];
  const products = Array.from({ length: 101 }, (_, i) => ({
    id: String(i),
    name: 'Product ' + (i + 1),
    stock: i === 100 ? 0 : 13,
  }));
  request.mockImplementation(async (url: string) => {
    if (url.includes('/channel-stock')) return new Response(null, { status: 404 });
    const params = new URL(url).searchParams;
    const start = Number(params.get('offset')),
      limit = Number(params.get('limit'));
    offsets.push(start + '/' + limit);
    return Response.json({ products: products.slice(start, start + limit), total: 101 });
  });
  const screen = mountWithPlugins(Stock);
  await flushPromises();
  await screen.get('.admin-toolbar select').setValue('out');
  await flushPromises();
  expect(offsets).toEqual(['0/25', '0/100', '100/100']);
  expect(screen.findAll('tbody tr')).toHaveLength(1);
  expect(screen.get('tbody').text()).toContain('Product 101');
});

it('searches all accounts by VAT number after changing pages and combines account filters', async () => {
  users.mockResolvedValue(
    Array.from({ length: 26 }, (_, i) => ({
      id: String(i),
      email: 'user' + (i + 1) + '@example.invalid',
      btw_number: 'BE' + (100 + i),
      role: 'customer',
      is_active: 1,
      is_verified: i === 0 ? 0 : 1,
    }))
  );
  const screen = mountWithPlugins(Users);
  await flushPromises();
  await screen.get(nextPage).trigger('click');
  expect(screen.get('tbody').text()).toContain('user26@');
  await screen.get(search).setValue('be100');
  expect(screen.findAll('tbody tr')).toHaveLength(1);
  expect(screen.get('tbody').text()).toContain('user1@');
  expect(screen.text()).not.toContain('UNDEFINED');
  const toggle = screen.get('.admin-toolbar button[aria-controls]');
  expect(toggle.attributes('aria-expanded')).toBe('false');
  await toggle.trigger('click');
  expect(toggle.attributes('aria-expanded')).toBe('true');
  await screen.get('.admin-toolbar select').setValue('verified');
  expect(screen.find('tbody').exists()).toBe(false);
  expect(users).toHaveBeenCalledOnce();
});

it('filters the complete category list and opens an active category with a relative preview URL', async () => {
  const screen = mountWithPlugins(Categories, { stubs: { Teleport: true } });
  await flushPromises();
  await screen.get(nextPage).trigger('click');
  expect(screen.get('tbody').text()).toContain('Category 26');
  await screen.get('.admin-toolbar select').setValue('inactive');
  expect(screen.findAll('tbody tr')).toHaveLength(1);
  await screen.get('.admin-toolbar select').setValue('active');
  await screen.get('tbody button').trigger('click');
  expect((screen.get('dialog input[type=checkbox]').element as HTMLInputElement).checked).toBe(
    true
  );
  const preview = screen.get('dialog img');
  await preview.trigger('error');
  expect(screen.find('dialog img').exists()).toBe(false);
  expect(screen.get('dialog form button').attributes('type')).toBe('button');
  expect(request).not.toHaveBeenCalled();
});

it('holds the upload indicator until all responses arrive and never presents failed uploads as saved', async () => {
  const waiting = pendingResponse();
  const upload = request.mockImplementation(async (_resource, options) => {
    return options.body.name === 'first.png'
      ? new Response(null, { status: 503 })
      : waiting.response;
  });
  try {
    const screen = mountWithPlugins(ImageUpload);
    const input = screen.get('input[type=file]');
    const files = ['first.png', 'second.png'].map(
      (name) => new File([''], name, { type: 'image/png' })
    );
    Object.defineProperty(input.element, 'files', { value: files });
    await input.trigger('change');
    await flushPromises();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(screen.emitted('uploading')).toEqual([[true]]);
    waiting.complete(uploadedImage('second.png'));
    await flushPromises();
    expect(screen.emitted('uploading')).toEqual([[true], [false]]);
    expect(screen.emitted('update:modelValue')).toBeUndefined();
    expect(screen.get('[role="alert"]').text()).toContain('Upload failed');
  } finally {
    upload.mockRestore();
  }
});

it('offers retry for an invalid order list instead of showing stale totals or crashing', async () => {
  let attempt = 0;
  request.mockImplementation(async (url: string) => {
    if (url.includes('/stats/summary')) return Response.json({ data: { overall: {} } });
    if (++attempt === 1) return Response.json({ data: { invoices: null } });
    return Response.json({ data: { invoices: [invoice], pagination: { total: 1 } } });
  });
  const screen = mountWithPlugins(Orders);
  await flushPromises();
  await screen.get('.admin-results [role="alert"] button').trigger('click');
  await flushPromises();
  expect(screen.find('[role="alert"]').exists()).toBe(false);
  expect(screen.get('tbody').text()).toContain('ORDER-1');
});

it('hides unknown counts, retries loading and marks signup data as unconfirmed', async () => {
  users.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([
    {
      id: 'legacy',
      email: 'legacy@example.invalid',
      role: 'customer',
      profile_source: 'registration',
    },
    { id: 'linked', email: 'linked@example.invalid', role: 'customer', profile_source: 'erpnext' },
  ]);
  const screen = mountWithPlugins(Users, { stubs: { Teleport: true } });
  await flushPromises();
  const firstOption = () => screen.get('.admin-toolbar select option').text();
  expect(firstOption()).not.toContain('(0)');
  await screen.get('[role="alert"] button').trigger('click');
  await flushPromises();
  expect(firstOption()).toContain('(2)');
  const rows = screen.findAll('tbody tr');
  expect(rows[0]!.text()).toContain('ERP link unconfirmed');
  expect(rows[1]!.text()).not.toContain('ERP link unconfirmed');
  await rows[0]!.get('button').trigger('click');
  expect(screen.text()).toContain('Showing registration details.');
  expect(screen.find('[role="dialog"] button.admin-btn').exists()).toBe(false);
});
