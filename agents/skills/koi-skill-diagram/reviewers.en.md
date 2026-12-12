# Critics of the skill scheme

The orchestrator sets up a list of steps, and the criticism of the frame is additionally given by the shot.
The critic does not edit the list or draw.

The list calls for a process `p-001`. In the picture, the figure is signed `b-001`, shooter
`l-001`. In the error table, the list critic writes `p-`, frame critic writes `b-`
and `l-`. Formulations «diamond» and «top-hand» fail.

## Skill critic

Check the list with `SKILL.md` and the skills it references.

FAIL, if:

- The mandatory participant or step of the skill is missing;
- The inner steps of another skill are drawn as part of this;
- side exit is not named, although the skill directly refers to another skill;
- Several agents with different roles are hidden under the same name.

## Critic of logic

FAIL, if:

- In one step there are two different reasons, and the exit from it is one;
- result («ready», column, «run hasn't started») It is written down before the fork which
  It is allowed, or it is written twice;
- branch «no» returns to the already delivered result, and not to the action of editing;
- After correction, the flow does not return to those who check;
- fork.

## Critic of notation

FAIL, if:

- It's not a diagram of activity: no entry, no action, no fork, no exit;
- Parallel steps are drawn sequentially;
- The question is not written on a diamond from which they diverge «yes» and «no»;
- The side exit looks as large as the main one;
- The icon does not coincide with the action (Document instead of the agent who rules).

## Critic of the frame

Look at the picture.

FAIL, if:

- the arrow breaks off, enters the wrong direction of the block or looks with a point against the move;
- The back loop is on the same trunk as the straight line;
- The icon overlaps the name or reads like a stream arrow;
- block more than one icon;
- Signature is cut by the line or fits on the arrow;
- The loop reads like a cliff, not a step back;
- There is no step in the picture, which is in the last list;
- The two words were in the same card again;
- The figure or arrow in the picture does not have a number `b-` / `l-`.
