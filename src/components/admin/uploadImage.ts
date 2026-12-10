const workerUrl =
  import.meta.env.VITE_CLOUDFLARE_WORKER_URL ||
  'https://b2b-image-handler.benkee-sauter.workers.dev';

// The signed upload address is temporary. Only the public image address goes into the catalogue.
export async function uploadImage(file: File, filename = file.name): Promise<string> {
  const response = await fetch(`${workerUrl}/api/images`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, contentType: file.type }),
  });
  if (!response.ok) throw new Error('Image signing failed');
  const { uploadUrl, publicUrl } = (await response.json()).data ?? {};
  if (
    typeof uploadUrl !== 'string' ||
    typeof publicUrl !== 'string' ||
    !uploadUrl.startsWith('https://') ||
    !new URL(uploadUrl).hostname.endsWith('.r2.cloudflarestorage.com') ||
    !publicUrl.startsWith('https://')
  )
    throw new Error('Invalid image upload destination');
  const uploaded = await fetch(uploadUrl, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': file.type },
    redirect: 'error',
  });
  if (!uploaded.ok) throw new Error('Image upload failed');
  return publicUrl;
}
