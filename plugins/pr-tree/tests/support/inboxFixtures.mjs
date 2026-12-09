// @ts-check
// An item of a plan's inbox, as the page gave it on 2026-11-27 at 8:45.

/**
 * @param {string} type
 * @param {object} given the fields of that type
 * @param {string} [consumedAt]
 * @returns {import("../../scripts/lib/inbox.mjs").InboxItem}
 */
export const buildInboxItem = (type, given, consumedAt) =>
  /** @type {import("../../scripts/lib/inbox.mjs").InboxItem} */ ({
    id: `20261127T084500000Z-00-${type}-a1b2c3`,
    at: "2026-11-27T08:45:00.000Z",
    via: "page",
    type,
    ...given,
    ...(consumedAt !== undefined && { consumedAt }),
  })
