(async () => {
  const send = (type, fields = {}) => window.parent.postMessage({ type, ...fields }, "*");

  try {
    window.EXCALIDRAW_ASSET_PATH = "https://cdn.jsdelivr.net/npm/@excalidraw/excalidraw@0.18.0/dist/prod/";
    const [{ createElement }, { createRoot }, { Excalidraw, serializeAsJSON }] = await Promise.all([
      import("https://esm.sh/react@19.0.0"),
      import("https://esm.sh/react-dom@19.0.0/client?deps=react@19.0.0"),
      import("https://esm.sh/@excalidraw/excalidraw@0.18.0?deps=react@19.0.0,react-dom@19.0.0&bundle"),
    ]);

    let editor;
    let version = 0;
    let signature;

    window.addEventListener("message", ({ source, data, ports }) => {
      if (source !== window.parent) return;
      if (data?.type === "canvas-init" && !editor) {
        createRoot(document.getElementById("editor")).render(createElement(Excalidraw, {
          initialData: { ...data.scene, scrollToContent: true },
          langCode: "ru-RU",
          theme: data.theme === "light" ? "light" : "dark",
          excalidrawAPI: (api) => { editor = api; },
          onChange: (elements, appState, files) => {
            if (appState.isLoading) return;
            const next = JSON.stringify([appState.viewBackgroundColor, Object.keys(files), elements.map((element) => [
              element.id, element.version, element.versionNonce,
            ])]);
            if (signature === undefined) send("canvas-ready");
            else if (signature !== next) send("canvas-changed", { version: ++version });
            signature = next;
          },
        }));
      } else if (data?.type === "canvas-save" && editor && ports[0]) {
        const scene = data.savedVersion === version ? null
          : serializeAsJSON(editor.getSceneElements(), editor.getAppState(), editor.getFiles(), "local");
        ports[0].postMessage({ scene, version });
        ports[0].close();
      }
    });
    send("canvas-load");
  } catch (error) {
    console.error(error);
    send("canvas-error");
  }
})();
