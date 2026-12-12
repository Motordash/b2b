import { useAuthStore } from '@/stores/auth';

const gateway = import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:8787';

export async function uploadImage(file: File): Promise<string> {
  const response = await useAuthStore().authenticatedFetch(`${gateway}/api/images`, {
    method: 'POST',
    headers: { 'Content-Type': file.type },
    body: file,
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Image upload failed');
  const url = (await response.json()).data?.publicUrl;
  if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error('Invalid image');
  return url;
}
