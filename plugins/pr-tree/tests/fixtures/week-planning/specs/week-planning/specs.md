# Component props — 4 screens of one design

Approved by the developer on 2026-11-26. Built on the inventory approved on 2026-11-26.
The decisions marked "Developer" are final: do not judge them again.

## DayTimeline — To adapt

| Prop      | Type                     | Required |
| --------- | ------------------------ | -------- |
| `variant` | `"default" \| "compact"` | no       |

## WeekDayRow — To create

| Prop         | Type          | Required |
| ------------ | ------------- | -------- |
| `weekday`    | `Weekday`     | yes      |
| `day`        | `DaySchedule` | yes      |
| `isInExcess` | `boolean`     | no       |

## WeekSchedule — To create

| Prop          | Type                         | Required |
| ------------- | ---------------------------- | -------- |
| `week`        | `WeekSchedule`               | yes      |
| `onDayPicked` | `(weekday: Weekday) => void` | yes      |

## WeekErrorCallout — To create

| Prop           | Type     | Required |
| -------------- | -------- | -------- |
| `dayTypeCount` | `number` | yes      |
