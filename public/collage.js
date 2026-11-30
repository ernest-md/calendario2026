export async function mountCollage(background, photos, resolve = async items => items) {
  const initial = await resolve(photos.slice(0, 14)).catch(() => []);
  if (!background.isConnected || initial.length === 0) return;
  const frames = initial.map(url => {
    const image = new Image();
    image.alt = '';
    image.decoding = 'async';
    image.src = url;
    background.append(image);
    return image;
  });
  if (photos.length <= frames.length) return;

  let nextPhoto = frames.length;
  let nextFrame = 0;
  let loading = false;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const timer = setInterval(async () => {
    if (!background.isConnected) { clearInterval(timer); return; }
    if (document.hidden || reducedMotion.matches || loading) return;
    loading = true;
    const image = new Image();
    try {
      const [url] = await resolve([photos[nextPhoto++ % photos.length]]);
      if (!url) return;
      image.src = url;
      await image.decode();
      if (background.isConnected) frames[nextFrame++ % frames.length].src = image.src;
    } catch {
      // Keep the current photo when a replacement cannot load.
    } finally {
      loading = false;
    }
  }, 2200);
}
