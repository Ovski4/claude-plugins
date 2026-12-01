// @ts-check
// Specs files as the skill figma-component-specs writes them, cut down to what pr-tree
// reads of them: the approval line and one section per component.

export const APPROVED_SPECS_TEXT = `# Component props — 2 screens of one design

Approved by the developer on 2026-11-26. Built on the inventory approved on 2026-11-26: Figma design version 2426144640023460834, code at commit 8d75a7a48.
The decisions marked "Developer" are final: do not judge them again.

## DayTimeline — To create

Props:

| Prop | Type | Required |
| --- | --- | --- |
| \`slots\` | \`PlanningSlot[]\` | yes |

## WeekGrid — To adapt

Props:

| Prop | Type | Required |
| --- | --- | --- |
| \`days\` | \`PlanningDay[]\` | yes |

## Shared rules

Every time is shown in the user's time zone.
`

export const DRAFT_SPECS_TEXT = `# Component props — 1 screen

Draft: not approved by the developer

## DayTimeline — To create
`
