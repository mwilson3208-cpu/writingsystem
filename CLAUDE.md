# Book Writing Profit System: Interactive Walkthrough

This project builds a guided, one-step-at-a-time walkthrough of the Book Writing Profit System, a process for producing nonfiction self-published books (print, ebook, audiobook), each ending with a free online course hosted in GoHighLevel that collects reader emails.

The owner is not a developer. Make technical decisions yourself and explain them in plain language.

## Source of truth

The owner's mind map export (PNG or WEBP from Buildin) is the only source of truth for what the steps are.

- Do not add, rename, merge, or reorder steps on your own.
- Use the map's wording for step titles, sub-step titles, and any text the map provides.
- If text in an export is hard to read, ask the owner instead of guessing.
- Every map export is saved in `maps/` as `YYYY-MM-DD-book-writing-profit-system.<ext>`.

## Files

| File | What it is |
| --- | --- |
| `steps.json` | All step content. The only place content lives. |
| `settings.json` | Title, tagline, colors, and the browser storage key. Change this to rebrand. |
| `src/template.html`, `src/styles.css`, `src/app.js` | The page shell, styles, and behavior. |
| `build.js` | Checks `steps.json` and writes `walkthrough.html`. Run `node build.js`. |
| `walkthrough.html` | The built, self-contained output. Never edit it by hand. |
| `tests/run-tests.js` | Browser test. Run `node tests/run-tests.js` after every change. |
| `maps/` | Dated map exports. |
| `CHANGELOG.md` | Every content change, newest first. |

## Content rules

- Direct coaching voice, second person, plain language, short paragraphs.
- No em dashes. No emojis. No hype. The build stops if `steps.json` contains an em dash.
- Where the map gives no detail, write a short draft and set `"draft": true` on that block. The walkthrough shows a "Draft, needs review" tag. Give the owner a list of every new draft so they can approve or correct it.
- When the owner approves a draft, set `"draft": false`. When they correct it, replace the text and set `"draft": false`.
- Steps that exist on the map with no content yet use `"status": "coming-soon"`. They show as "Coming soon" and do not count against progress.

## Permanent IDs (do not break these)

Saved progress is stored in each person's browser, keyed by `id`, never by position or number.

- Every step, checklist item, and prompt has an `id` (lowercase letters, numbers, hyphens).
- Never change or reuse an existing `id`, even if the title or number changes. Changing an id makes that item's saved checks disappear for every user.
- New items get new ids. Removed items simply disappear; their saved data stays in the browser and returns if the id ever comes back.
- Display numbers ("Step 2", "1.3") are separate from ids and can change freely.

## steps.json shape

Each ready step has: `id`, `status`, `title`, `why`, `before`, `checklist[]`, `callouts[]`, `tools[]`, `doneWhen`.
Text blocks are `{ "text": "...", "draft": true|false }`. A blank line in `text` starts a new paragraph.
Checklist items have: `id`, `number`, `title`, `detail` (text block or null), `prompts[]`, `next` (text block or null).
Prompts have: `id`, `title`, `intro`, `link` (`{label,url}` or null), `text`, `draft`. Text in `[BRACKETS]` is highlighted.
Tools have: `label`, `url` (or null), `note`, `draft`.

Map sections translate this way: Goal = `why`, Before you start = `before`, sub-steps = `checklist`, Move on when = `doneWhen`, other labeled boxes = `callouts`.

## Update procedure (when the owner brings a new map export)

1. Save the export to `maps/` with today's date in the filename.
2. Read it carefully. Ask about anything hard to read.
3. Compare it to `steps.json`. Show the owner a plain list of what was added, changed, and removed, plus any new drafts you would write. Wait for approval.
4. Update `steps.json`. Keep every existing id. Give new items new ids.
5. Run `node build.js`.
6. Run `node tests/run-tests.js` and confirm everything passes.
7. Add an entry to `CHANGELOG.md`: the date, the map file used, and what was added, changed, removed, and drafted.
8. Tell the owner what changed and list every block still tagged "Draft, needs review".

## Technical rules

- Plain HTML, CSS, and JavaScript. No frameworks, no external libraries, no internet connection needed.
- Mobile first: large tap targets (48px), readable type, strong contrast, no sideways scrolling.
- Progress lives in `localStorage` under the key in `settings.json`. Do not change that key, or everyone's saved progress will seem to vanish.
- Export and Import move progress as a JSON file. Import merges by project id.
- Do not publish anything online until the owner chooses where.
