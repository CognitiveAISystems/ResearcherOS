# HTML-pattern bpmn-js

One file. Script and styles only with CDN, XML diagrams.
Numbers are taken from an already accepted list, not invented again.

| In the list | In BPMN |
|---|---|
| Pathway | `bpmn:lane` inside `bpmn:participant` |
| `p-00N` action | `bpmn:task`, name `b-00N. <short-act>` |
| diamond/no | `bpmn:exclusiveGateway`, name `b-00N` |
| Feature of separation and collection | `bpmn:parallelGateway`, name `b-00N` |
| Entrance | `bpmn:startEvent` |
| Main exit | `bpmn:endEvent` |
| Side exit | `bpmn:endEvent` |
| `l-00N` | `bpmn:sequenceFlow`, name `l-00N` |

Draw the number of links separately from the line, in color with opacity 0.45. Don't put it
`l-00N` in the center of the arrow and do not block the name of the block.

The icons lie in `assets/` of this skill and are connected to tasks, not
repaint:

| File | Where? |
|---|---|
| `human.svg` | man |
| `agent.svg` | agent, critic, editing |
| `search.svg` | reading |
| `knowledge.svg` | A step where the main action is knowledge, not search |
| `document.svg` | draft |

There's one icon in one block HTML her side no less 40px. Put her down
on the task, not over the name or where it can be mistaken for an arrow
Don't put search and knowledge together in the same task.

`BPMNPlane bpmnElement` — this collaboration, do not participant. Otherwise
bpmn-js writer `unsupported bpmnElement`.

Last point `sequenceFlow` — side of the target, the point looks at the block.
Going down ends on the top side «no» splits off
a straight arrow and does not enter the block from the back of the same line:
Bypass and free entrance. The path in the picture is the same as
`flowNodeRef`: Don't draw a person's block in the agent band.

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <title>Skill's scheme</title>
  <style>
    html, body, #canvas { height: 100%; margin: 0; }
    .id-label { fill: rgba(21, 19, 19, 0.45); font: 600 14px sans-serif; }
  </style>
  <script src="https://unpkg.com/bpmn-js@17/dist/bpmn-viewer.development.js"></script>
</head>
<body>
  <div id="canvas"></div>
  <script>
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <!-- accepted BPMN: participant, lanes, tasks, gateways, sequenceFlow -->`;
    const viewer = new BpmnJS({ container: '#canvas' });
    viewer.importXML(xml).then(() => viewer.get('canvas').zoom('fit-viewport'));
  </script>
</body>
</html>
```

If CDN It's unavailable, don't replace the diagram with a picture
The page didn't open, and leave it XML file.
