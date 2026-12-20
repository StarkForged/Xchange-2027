import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// Report-level slicer state for the Power BI–style dashboards. Kept in a
// store (not component state) so slicers survive switching report pages and
// reloads, just like Power BI keeps filters per report.
//
// `admin` and `user` are separate scopes so an admin's slicers never leak
// into the member dashboard on the same browser.

const DEFAULTS = { range: 30, category: 'all', status: 'all', page: 'overview', filterPaneOpen: true }

const useDashboardFilters = create(
  persist(
    (set) => ({
      admin: { ...DEFAULTS },
      user:  { ...DEFAULTS },
      setFilter: (scope, key, value) =>
        set((s) => ({ [scope]: { ...s[scope], [key]: value } })),
      resetFilters: (scope) =>
        set((s) => ({ [scope]: { ...DEFAULTS, page: s[scope].page, filterPaneOpen: s[scope].filterPaneOpen } })),
    }),
    { name: 'xchange-dashboard-filters' }
  )
)

export default useDashboardFilters
