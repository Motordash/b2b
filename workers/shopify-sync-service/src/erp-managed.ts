export default {
  fetch(request: Request) {
    const path = new URL(request.url).pathname;
    if (path === '/' || path === '/health') {
      return Response.json({ status: 'ok', inventory_source: 'erpnext' });
    }
    return Response.json({ code: 'inventory/erpnext-managed' }, { status: 410 });
  },
} satisfies ExportedHandler;
