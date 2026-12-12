---
name: koi-skill-diagram
description: >-
  Draw one ResearcherOS skill as a UML activity diagram in Figma or as one
  HTML page with bpmn-js. Use when the user asks to draw, finish, fix, or
  export a skill diagram, activity diagram, or UML scheme of how a skill works.
---

# Skill's scheme

One activity diagram at a time. The next skill does not start until the person
I didn't take the current shot. I don't want to delete or repaint someone else's sketch
header.

It's a skill diagram, not an experiment, not a report
`koi-grill-experiment` and `koi-report-review` instead.

## All right

1. **Reader** reading `SKILL.md` The Skills and Skills on which it is
   referential «never-start» and «step». Writes a list by template
   Down below Figma doesn't change anything.
2. **Three critics of the list** parallelly, readonly: skill, logic, notation.
   Prompts in [reviewers.en.md](reviewers.en.md).
3. Anybody `FAIL` — Orchestrator rules the list and calls again only the fallen.
   Maximum 3 After the third round `FAIL` show the table to a person and not
   paint.
4. **Draftsman** It only draws a list that all three have returned `PASS`.
   Where to draw, decides the person: frame Figma one HTML-File list,
   number `p-` / `b-` / `l-` And the rules for criticizing the frame are the same.
5. **Critic of the frame** The geometry is fixed in the drawing
   The picture is missing a step or two meanings are stuck together again `FAIL` logic:
   Go back to the list, do not move the figures blindly.
6. To show the person a picture and one phrase: what is the main exit on the diagram and what
   deliberately carried out in another skill.

Every critic responds like this:

```text
Line 1: PASS or FAIL
If FAIL: table Where | What's wrong? | How to fix it
```

Subagent: `generalPurpose`, `readonly: true`, `run_in_background: false`.
Three Critics of the List Launch in One Message.

## List template

```text
skill: <name>
Footage: <a reference to a frame if the person has given>
Not coming in:
- <skilful> — <side exit or separate frame, why>
Pathways: The Man | <nameplate>
Entrance: <who brings what>
Main exit: <One state that occurs once>
Side exit: <if there is, less than the main>
Processes:
- p-001 | <path> | <single-act> | <icon> | <from> | <whereabouts>
Blocks:
- b-001 | paint p-001
Links:
- l-001 | b-001 → b-002
Forks:
- p-00N | <question> | yes → p-00N | no → p-00N
In parallel:
- afterward p-00N simultaneously p-00N, p-00N, p-00N, together p-00N
```

Rules of the list:

- One step, one action. «Write the first draft» and «copy
  comment» — step-step.
- Outcome («ready», kanban column, no run started) It's just the main thing
  After the passage, which allows it.
- Branch «no» It goes back to the step that changes the text, and from there back to the,
  Not on the card of the already passed result.
- Parallel agents are named for roles from the skill, not folded into «Agent».
- Neighboring Skill - either side exit or row «Not coming in». His innermost
  footsteps.
- Numbers with zeros to three digits: the process `p-001`, block `b-001`, linkage `l-001`.
  The process lives on the list. The block is the figure that draws it. The connection is one
  Critics of the list call `p-`. Critic of the frame calls `b-` and `l-`
  from a picture, not «diamond».

## Where to draw?

The man didn't name the surface - ask once: Figma or HTML. Don't draw
both.

### Figma

File ResearcherOS `SGZwaytbKUgjzTUOchPlvG`, page Specs. Icons to clone
from the page, not from the nested group:

| Meaning | Node |
|---|---|
| Agent | `1056:1258` Bot icon |
| Search | `1077:1693` |
| Knowledge | `1077:1700` |
| Document | `1077:1713` |

Skill icons lie in `assets/` near this file: `agent.svg`,
`search.svg`, `knowledge.svg`, `document.svg`, `human.svg`. In Figma take
The same nodes as before `human.svg`, until he gives
There's a maximum of one icon in one block, and it's noticeably larger
number signatures: HTML less 40px, in Figma less 280px lengthily
If the step is both about finding and learning, pick one icon from the main one
action.
The clone first inserts into the frame and checks the size; a group with children in
page coordinates should not be scaled.

Pathways are human and agents. Scheme signatures, including «yes» / «no», font 100.
Numbers `b-001` / `l-001` typeface 100, but the pouring is translucent (opacity
0.45), So the number doesn't argue with the name of the block
It's the top corner of the figure and it doesn't overlap the arrow
Entrance, exit, rhombus, fork-line and collection line
receiver `b-`.
Keep the header on. The arrow is the barrel rectangle and the triangle;
The point touches the side of the figure into which the flow enters, not the empty space
Going from top to bottom goes to the top of the block, going from left to right goes to left
The reverse loop does not lie on the same barrel as the straight line, nor does it
He looks at him with a point of view: he bypasses the block and enters the free one
The icon doesn't overlap the name or read like a flow arrow;
if export Figma cropped and looks like an arrow, replace the file in `assets/`
The fork is a rhombus, and both branches are signed and come out.
Parallel steps – a thick separation feature and the same collection feature.
The main exit is a large ring at the bottom, the side is smaller and to the side
The figure of a man is in his path, the figure of an agent is in his path
track.

### HTML

One file `skill-diagram.html` next to the task, without assembly and without new
It's a package in the repository [bpmn-js](https://bpmn.io/) with CDN
and shows a diagram of BPMN XML. The frame and correspondence of the figures - in
[html.en.md](html.en.md).

The list path — `lane`. Action — `task`, number `b-001`.
rhomb «yes/no» — `exclusiveGateway`. Parallel critics — `parallelGateway`
Separation and assembly. Entrance and main exit — `startEvent` and `endEvent`.
Side exit — `endEvent` It's smaller than the main one — `sequenceFlow` with
number `l-001` sideways, opacity 0.45, like-in Figma. Signatures «yes» and
«no» — Flow names, not individual blocks.

Do not draw the insides of someone else's skill and do not replace the list with your layout.
The critic of the frame looks at the picture of the open page and calls the same `b-` and `l-`.

Before answering the person, say: the phase, which of the critics has passed, how many have been
rounds, and where the scheme went.
