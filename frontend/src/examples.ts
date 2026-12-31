export interface ExampleQuery {
  name: string;
  query: string;
}

export const EXAMPLE_QUERIES: ExampleQuery[] = [
  {
    name: "Top products by revenue",
    query: `-- Top products by revenue over the last 3 months
SELECT
  p.id,
  p.name,
  p.category,
  SUM(s.quantity) AS total_quantity,
  ROUND(SUM(s.quantity * s.unit_price), 2) AS total_revenue
FROM sales AS s
JOIN products AS p ON p.id = s.product_id
WHERE s.sold_at >= CURRENT_DATE - INTERVAL '3 months'
GROUP BY p.id, p.name, p.category
ORDER BY total_revenue DESC
LIMIT 10;`,
  },
  {
    name: "Sales of one customer (missing index)",
    query: `-- customer_id has no index, so every sale is read
SELECT id, product_id, quantity, unit_price, sold_at
FROM sales
WHERE customer_id = 42
ORDER BY sold_at DESC;`,
  },
  {
    name: "Large sort (spills to disk)",
    query: `-- Sorting every sale needs more than the default work_mem
SELECT id, product_id, unit_price, sold_at
FROM sales
ORDER BY unit_price DESC, id;`,
  },
  {
    name: "Monthly revenue with a running total",
    query: `-- WITH query and window function
WITH monthly AS (
  SELECT
    date_trunc('month', sold_at) AS month,
    SUM(quantity * unit_price) AS revenue
  FROM sales
  GROUP BY 1
)
SELECT
  month::date,
  ROUND(revenue, 2) AS revenue,
  ROUND(SUM(revenue) OVER (ORDER BY month), 2) AS running_total
FROM monthly
ORDER BY month;`,
  },
  {
    name: "Function on an indexed column",
    query: `-- The function hides sold_at from its index
SELECT count(*)
FROM sales
WHERE date_trunc('day', sold_at) = date_trunc('day', now() - INTERVAL '30 days');`,
  },
];
