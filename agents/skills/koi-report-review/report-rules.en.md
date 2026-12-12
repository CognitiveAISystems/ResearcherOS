# Report formatting

Use [the template](report-skeleton.en.md). These rules take precedence for
formatting. Write §1, §2, results prose and conclusions so they can be used
in a paper with minimal editing. Avoid bold emphasis. Match header status
to the board.

## Structure

- §1 states why the experiment matters. Keep results out of this section.
- §2 defines the primary metric and final protocol. Use public names.
- §3 covers each run, preparation, tasks, collection, commands and completion.
  Record training quantities and local implementation details here.
- §4 onward contains only §N.1 Results and §N.2 Conclusions per experiment.
  Refer back to §3.x instead of repeating setup or collection.
- Keep raw tables, dumps and full paths in the appendix.

## Subtasks

In every §3.x give a one- or two-line checklist entry per task. Begin with
a concrete action, named data or model, the scale, acceptance criterion and
output. Put optional scripts, flags and files in parentheses at the end.
Specify ordering and relevance to §1 or §2 where unclear. Complete a box
only when the stated measurable output exists. Avoid broad promises to
improve a model or run a sweep. Keep conclusions out of the checklist.

- [ ] Generate 5, 64, 128 and 256 responses per prompt from the base model on
  five stuck transitions. Count distinct actions and save JSON (MODEL=base,
  sweep_base_….json).
- [ ] In §5.2 use table C to compare base and adapter action diversity as
  the sample count increases.

## Names and evidence

Assign a short, consistent public name to every dataset, test set, environment
and major artifact in §3. Propose meaningful names such as CrafText-nav-test
and ask when uncertain. Use descriptive model names such as base Qwen3-4B-Instruct
or adapter after mini-SFT. Explain internal identifiers. Use public names in
§1, §2, conclusions and protocol lines. Use meaningful headings without run
IDs, file names or protocol parameters.

In §N.1 show checkpoint aggregates under the §2 final protocol in table A.
Put parameters in a Protocol line below the table. Label diagnostics separately
as outside the final test. They cannot establish completion when the final
test is required. Keep raw logs, goals and interpretation out of §N.1.

In §N.2 explain each table and then the overall finding. State the judgment
first and support it with numbers. Example: “On the held-out CrafText
navigation test, mean diversity rose from 1.50 to 1.78.” Check the section
boundaries, names, absence of bold emphasis and measurable tasks before saving.
