import React, { useMemo } from "react"
import type { Product } from "@/types/product"
import type { Purchase } from "@/types/purchase"
import type { Sale } from "@/types/sale"
import { buildSmartAnalytics } from "@/lib/ai/analytics"
import { formatINR } from "@/lib/formatters"

interface SmartAnalyticsPanelProps {
  products: Product[]
  sales: Sale[]
  purchases: Purchase[]
}

export const SmartAnalyticsPanel: React.FC<SmartAnalyticsPanelProps> = ({
  products,
  sales,
  purchases,
}) => {
  const analytics = useMemo(
    () => buildSmartAnalytics({ products, sales, purchases }),
    [products, sales, purchases]
  )

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Section title="Fast movers">
          {analytics.fastMovers.map((row) => (
            <Row key={row.productId} label={row.name} value={`${row.unitsSold} sold`} />
          ))}
        </Section>
        <Section title="Slow movers">
          {analytics.slowMovers.map((row) => (
            <Row key={row.productId} label={row.name} value={`${row.unitsSold} sold`} />
          ))}
        </Section>
        <Section title="Dead stock">
          {analytics.deadStock.length === 0 ? (
            <p className="text-xs text-muted-foreground">No dead stock.</p>
          ) : (
            analytics.deadStock.map((row) => (
              <Row key={row.productId} label={row.name} value={`${row.stock} sitting`} />
            ))
          )}
        </Section>
        <Section title="Margin leaders">
          {analytics.marginByProduct.slice(0, 6).map((row) => (
            <Row
              key={row.productId}
              label={row.name}
              value={`${row.marginPercent}% • ${formatINR(row.profit)}`}
            />
          ))}
        </Section>
      </div>
      <Section title="Supplier price compare">
        {analytics.supplierPriceCompare.slice(0, 8).map((row) => (
          <div key={row.productId} className="text-xs py-1.5 border-b last:border-0">
            <p className="font-medium">{row.name}</p>
            <p className="text-muted-foreground">
              {row.suppliers
                .map((s) => `${s.supplierName}: ${formatINR(s.lastCost)}`)
                .join(" • ")}
            </p>
          </div>
        ))}
      </Section>
      <Section title="Festival / season outlook">
        {analytics.festivalOutlook.map((row) => (
          <div key={row.name} className="text-xs py-1.5">
            <p className="font-semibold">
              {row.name} <span className="text-muted-foreground font-normal">({row.window})</span>
            </p>
            <p className="text-muted-foreground">{row.hint}</p>
          </div>
        ))}
      </Section>
    </div>
  )
}

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="rounded-2xl border bg-card p-4">
    <h3 className="text-sm font-bold mb-2">{title}</h3>
    {children}
  </div>
)

const Row: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-center justify-between gap-2 text-xs py-1">
    <span className="truncate">{label}</span>
    <span className="font-mono text-muted-foreground shrink-0">{value}</span>
  </div>
)
