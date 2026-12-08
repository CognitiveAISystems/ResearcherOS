# HTML-схема на bpmn-js

Один файл. Скрипт и стили только с CDN, XML схемы внутри страницы.
Номера берутся из уже принятого списка, не придумываются заново.

| В списке | В BPMN |
|---|---|
| Дорожка | `bpmn:lane` внутри одного `bpmn:participant` |
| `p-00N` действие | `bpmn:task`, имя `b-00N. <короткое действие>` |
| Ромб да/нет | `bpmn:exclusiveGateway`, имя `b-00N` |
| Черта разделения и сбора | `bpmn:parallelGateway`, имя `b-00N` |
| Вход | `bpmn:startEvent` |
| Главный выход | `bpmn:endEvent` |
| Боковой выход | `bpmn:endEvent` |
| `l-00N` | `bpmn:sequenceFlow`, имя `l-00N` |

Номера связей рисуй отдельно от линии, цветом с opacity 0.45. Не клади
`l-00N` в центр стрелки и не перекрывай им имя блока.

Иконки лежат в `assets/` этого скилла и подключаются к задачам, не
рисуются заново:

| Файл | Куда |
|---|---|
| `human.svg` | человек |
| `agent.svg` | агент, критик, правка |
| `search.svg` | чтение и поиск |
| `knowledge.svg` | шаг, где главное действие — знания, а не поиск |
| `document.svg` | черновик или другой документ |

В одном блоке одна иконка. На HTML её сторона не меньше 40px. Ставь её
над задачей, не поверх названия и не туда, где её можно принять за стрелку
потока. Не ставь поиск и знания рядом в одной задаче.

`BPMNPlane bpmnElement` — это collaboration, не participant. Иначе
bpmn-js пишет `unsupported bpmnElement`.

Последняя точка `sequenceFlow` — сторона цели, остриё смотрит в блок.
Ход вниз кончается на верхней стороне. Петля «нет» не делит отрезок с
прямой стрелкой и не входит в блок с обратной стороны той же линии:
обход и вход в свободную сторону. Дорожка на картинке совпадает с
`flowNodeRef`: блок человека не рисуй в полосе агентов.

```html
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <title>Схема скилла</title>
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
    <!-- принятый BPMN: participant, lanes, tasks, gateways, sequenceFlow -->`;
    const viewer = new BpmnJS({ container: '#canvas' });
    viewer.importXML(xml).then(() => viewer.get('canvas').zoom('fit-viewport'));
  </script>
</body>
</html>
```

Если CDN недоступен, не подменяй схему картинкой. Скажи человеку, что
страница не открылась, и оставь XML в файле.
