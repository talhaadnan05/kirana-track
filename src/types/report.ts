export type DateRangePreset =
  | "today"
  | "7d"
  | "30d"
  | "this_month"
  | "last_month"
  | "custom"

export interface DateRangeFilter {
  startDate: string // YYYY-MM-DD
  endDate: string // YYYY-MM-DD
  preset: DateRangePreset
}

export interface MetricDeltas {
  gross_revenue: number | null
  cogs: number | null
  gross_profit: number | null
  net_profit: number | null
}

export interface ReportSummary {
  start_date: string
  end_date: string
  previous_start_date?: string
  previous_end_date?: string
  gross_revenue: number
  cogs: number
  gross_profit: number
  net_profit: number
  sales_count: number
  expenses_total: number
  purchases_total: number
  deltas: MetricDeltas
}

export interface SalesVsPurchasesPoint {
  date: string // YYYY-MM-DD
  label: string // "12 Sep"
  sales: number
  purchases: number
}

export interface CategoryExpensePoint {
  category: string
  label: string
  amount: number
  percentage: number
  color: string
}

export interface TopProductReportItem {
  id: string
  name: string
  brand?: string
  category: string
  unitsSold: number
  unit: string
  revenue: number
  cogs: number
  profit: number
  marginPercent: number
}
