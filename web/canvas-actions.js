// Only allow drawing data. Never pass arbitrary agent properties to the editor.
function drawingChanges(patch, scene, convert, copy) {
  const {create = [], update = []} = patch;
  const invalid = () => { throw new Error("Проверьте формат рисунка в ответе агента."); };
  if (![create, update].every(Array.isArray) || !create.length && !update.length ||
      create.length + update.length > 200) invalid();
  function fields(input) {
    const result = {};
    for (const [key, value] of Object.entries(input)) {
      if (["x", "y", "width", "height", "fontSize"].includes(key)) {
        if (!Number.isFinite(value) || Math.abs(value) > 100000 ||
            (["width", "height", "fontSize"].includes(key) && value <= 0) ||
            (key === "fontSize" && value > 256)) invalid();
      } else if (["strokeColor", "backgroundColor"].includes(key)) {
        if (typeof value !== "string" || !/^(#[\da-f]{6}|transparent)$/i.test(value)) invalid();
      } else if (key === "text") {
        if (typeof value !== "string" || !value.trim() || value.length > 4000) invalid();
      } else invalid();
      result[key] = value;
    }
    return result;
  }
  const changes = new Map();
  for (const {id, version, ...input} of update) {
    const old = scene.find(e => e.id === id && !e.isDeleted);
    if (!old || old.version !== version) throw new Error("Объект изменился. Выделите его заново и повторите запрос.");
    const props = fields(input);
    if (!Object.keys(props).length || changes.has(id)) invalid();
    if (props.text !== undefined) {
      if (old.type !== "text") invalid();
      props.originalText = props.text;
    }
    changes.set(id, copy(old, props));
  }
  const shapes = create.map(({type, points, ...input}) => {
    const shape = {type, ...fields(input)};
    if (shape.x == null || shape.y == null || !["rectangle","ellipse","diamond","text","arrow","line"].includes(type)) invalid();
    if ((type === "text") !== Boolean(shape.text)) invalid();
    if (["arrow","line"].includes(type)) {
      if (!Array.isArray(points) || points.length < 2 || points.length > 100 ||
          !points.every(p => Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(v) && Math.abs(v) <= 100000))) invalid();
      shape.points = points;
    }
    return shape;
  });
  const added = convert(shapes);
  return {elements: [...scene.map(e => changes.get(e.id) || e), ...added], targets: [...changes.values(), ...added]};
}
