// WebKit's route inspector can omit multipart file bytes. Observe the browser's FormData before fetch.
export async function observeRecognitionUploads(page) {
  await page.addInitScript(() => {
    window.uploads = [];
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = function(input, init) {
      if (!String(input).endsWith("/recognize") || !(init?.body instanceof FormData)) return fetchOriginal(input, init);
      const image = init.body.get("image");
      window.uploads.push((async () => {
        const digest = await crypto.subtle.digest("SHA-256", await image.arrayBuffer());
        return {name:image.name, type:image.type, bytes:image.size,
          sha256:Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("")};
      })());
      return fetchOriginal(input, init);
    };
  });
}
