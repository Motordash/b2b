// The browser never receives storage credentials or chooses the public object key.
const base = 'https://pub-cb149d2752ce4088be2178bfdad56f1d.r2.dev/';
const limit = 10 * 1024 * 1024;

function imageType(bytes: Uint8Array) {
  const header = String.fromCharCode(...bytes.slice(0, 12));
  if (header.startsWith('\xff\xd8\xff')) return 'jpeg';
  if (header.startsWith('\x89PNG\r\n\x1a\n')) return 'png';
  if (/^GIF8[79]a/.test(header)) return 'gif';
  if (header.startsWith('RIFF') && header.slice(8) === 'WEBP') return 'webp';
}

export async function saveProductPhoto(request: Request, bucket?: R2Bucket) {
  if (!bucket) return new Response(null, { status: 503 });
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      return new Response(null, { status: 413 });
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const type = imageType(bytes);
  if (!type || request.headers.get('Content-Type') !== 'image/' + type)
    return new Response(null, { status: 415 });
  const key = 'products/' + crypto.randomUUID() + '.' + type;
  await bucket.put(key, bytes, {
    httpMetadata: { contentType: 'image/' + type, cacheControl: 'public, max-age=31536000, immutable' },
  });
  return Response.json({ data: { publicUrl: base + key } });
}
