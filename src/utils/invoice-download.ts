import { useAuthStore } from '../stores/auth';

export async function downloadInvoice(event: MouseEvent, path: string) {
  // Previous Stripe PDFs are ordinary external links. Only attach credentials to our own gateway.
  if (!/^\/(?:api|admin)\/invoices\/[a-zA-Z0-9_-]+\/pdf$/.test(path)) return;
  event.preventDefault();
  try {
    const gateway = import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:8787';
    const response = await useAuthStore().authenticatedFetch(gateway + path);
    if (!response.ok || !response.headers.get('Content-Type')?.startsWith('application/pdf'))
      throw new Error('Factuur tijdelijk niet beschikbaar.');
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'factuur.pdf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    window.alert('De factuur kon niet worden gedownload. Probeer het opnieuw.');
  }
}
