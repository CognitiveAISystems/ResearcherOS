(async () => {
  const send = (type, fields = {}) => window.parent.postMessage({ type, ...fields }, "*");

  try {
    window.EXCALIDRAW_ASSET_PATH = "https://cdn.jsdelivr.net/npm/@excalidraw/excalidraw@0.18.0/dist/prod/";
    const [{ createElement }, { createRoot }, { Excalidraw, serializeAsJSON, exportToBlob, convertToExcalidrawElements, newElementWith, CaptureUpdateAction }] = await Promise.all([
      import("https://esm.sh/react@19.0.0"),
      import("https://esm.sh/react-dom@19.0.0/client?deps=react@19.0.0"),
      import("https://esm.sh/@excalidraw/excalidraw@0.18.0?deps=react@19.0.0,react-dom@19.0.0&bundle"),
    ]);

    let selection = "";
    let editor, renderEditor;
    let version = 0;
    let signature;

    window.addEventListener("message", async ({ source, data, ports }) => {
      if (source !== window.parent) return;
      if (data?.type === "canvas-init" && !editor) {
        const root = createRoot(document.getElementById("editor"));
        renderEditor = busy => root.render(createElement(Excalidraw, {
          viewModeEnabled: busy,
          initialData: { ...data.scene, scrollToContent: true },
          langCode: data.language === "en" ? "en" : "ru-RU",
          theme: "light",
          excalidrawAPI: (api) => { editor = api; },
          onChange: (elements, appState, files) => {
            if (appState.isLoading) return;
            const ids = Object.keys(appState.selectedElementIds).filter(id => appState.selectedElementIds[id]);
            if (selection !== ids.join(",")) {
              selection = ids.join(",");
              send("canvas-selection", {count: ids.length});
            }
            const next = JSON.stringify([appState.viewBackgroundColor, Object.keys(files), elements.map((element) => [
              element.id, element.version, element.versionNonce,
            ])]);
            if (signature === undefined) send("canvas-ready");
            else if (signature !== next) send("canvas-changed", { version: ++version });
            signature = next;
          },
        }));
        renderEditor(false);
      } else if (data?.type === "canvas-readonly" && renderEditor) {
        renderEditor(data.busy);
      } else if (data?.type === "canvas-attach" && editor) {
        try {
          const selected = editor.getAppState().selectedElementIds;
          const elements = editor.getSceneElements().filter(e => selected[e.id] || selected[e.containerId] || selected[e.frameId]);
          if (!elements.length) throw new Error();
          const json = JSON.stringify(elements);
          const png = await exportToBlob({elements, files: editor.getFiles(), mimeType: "image/png",
            maxWidthOrHeight: 1600, appState: {exportBackground: true, exportEmbedScene: false}});
          send("canvas-files", {png, json, count: elements.length});
        } catch {
          send("canvas-problem", {message: "Не удалось прикрепить выделение."});
        }
      } else if (data?.type === "canvas-draw" && editor) {
        try {
          const {elements, targets} = drawingChanges(data.patch, editor.getSceneElementsIncludingDeleted(),
            convertToExcalidrawElements, newElementWith);
          editor.updateScene({elements, appState: {selectedElementIds: {}, selectedGroupIds: {}},
            captureUpdate: CaptureUpdateAction.IMMEDIATELY});
          editor.scrollToContent(targets, {fitToContent: true});
        } catch (error) {
          send("canvas-problem", {message: error.message});
        }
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
