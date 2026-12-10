// PDF.js 5.4.624 is bundled locally so the desktop editor can preview papers offline.
export function createPaperPreview() {
  const body = document.getElementById("paper-frame");
  const controls = document.getElementById("paper-pdf-controls");
  const previous = controls.querySelector("[data-step='-1']");
  const next = controls.querySelector("[data-step='1']");
  const counter = controls.querySelector("output");
  const zoom = controls.querySelector("select");
  const assets = new URL("./vendor/pdfjs/", import.meta.url);
  let library, loading, pdf, rendering, source, revision = 0, pageNumber = 1;

  function clear() {
    revision++;
    source = null;
    rendering?.cancel();
    rendering = null;
    if (loading) void loading.destroy().catch(() => {});
    loading = pdf = null;
    pageNumber = 1;
    zoom.value = "1";
    controls.hidden = true;
    body.replaceChildren();
  }

  async function draw() {
    if (!pdf || !body.clientWidth) return;
    const request = ++revision;
    rendering?.cancel();
    previous.disabled = pageNumber <= 1;
    next.disabled = pageNumber >= pdf.numPages;
    counter.textContent = `${pageNumber} / ${pdf.numPages}`;
    try {
      const page = await pdf.getPage(pageNumber);
      if (request !== revision) return;
      const scale = (body.clientWidth - 12) / page.getViewport({ scale: 1 }).width * Number(zoom.value);
      const viewport = page.getViewport({ scale: Math.max(.1, scale) });
      const sheet = document.createElement("div");
      sheet.className = "paper-preview-sheet";
      sheet.style.width = viewport.width + "px";
      sheet.style.height = viewport.height + "px";
      const canvas = document.createElement("canvas");
      const ratio = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(viewport.width, viewport.height));
      canvas.width = Math.ceil(viewport.width * ratio);
      canvas.height = Math.ceil(viewport.height * ratio);
      canvas.setAttribute("aria-hidden", "true");
      sheet.append(canvas);
      rendering = page.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
      await rendering.promise;
      if (request !== revision) return;
      body.replaceChildren(sheet);
      const text = document.createElement("div");
      text.className = "paper-pdf-text";
      text.style.setProperty("--total-scale-factor", viewport.scale);
      sheet.append(text);
      await new library.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport }).render();
    } catch (error) {
      if (request === revision && error.name !== "RenderingCancelledException" && !body.querySelector("canvas")) {
        body.textContent = "Не удалось показать страницу. Откройте PDF в отдельном окне.";
      }
    }
  }

  controls.addEventListener("click", event => {
    const step = event.target.closest("[data-step]")?.dataset.step;
    if (!step || !pdf) return;
    pageNumber = Math.max(1, Math.min(pdf.numPages, pageNumber + Number(step)));
    body.scrollTop = 0;
    void draw();
  });
  zoom.addEventListener("change", draw);
  let width = 0;
  new ResizeObserver(() => {
    if (width === body.clientWidth) return;
    width = body.clientWidth;
    void draw();
  }).observe(body);

  async function open(url) {
    if (source === url) return;
    clear();
    source = url;
    body.textContent = "Загрузка PDF…";
    try {
      library ||= await import("./vendor/pdfjs/pdf.min.mjs");
      if (source !== url) return;
      library.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", assets).href;
      const task = library.getDocument({
        url, isEvalSupported: false,
        cMapUrl: new URL("cmaps/", assets).href, cMapPacked: true,
        standardFontDataUrl: new URL("standard_fonts/", assets).href,
        wasmUrl: new URL("wasm/", assets).href,
      });
      loading = task;
      const loaded = await task.promise;
      if (loading !== task) return;
      pdf = loaded;
      controls.hidden = false;
      await draw();
    } catch {
      if (source === url) body.textContent = "Не удалось загрузить предпросмотр. Откройте PDF в отдельном окне.";
    }
  }
  return { clear, open };
}
