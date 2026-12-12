# When a Postgres index helps, and when it does not

If you have ever added an index to a slow query and watched it get faster, you may have decided that indexes are always good. They are useful, but they are not free, and they only help in certain situations. This post walks through the basics so you can make the call yourself.

## What an index does

An index is a separate structure that lets Postgres find rows without scanning the whole table. Think of the index at the back of a textbook: instead of reading every page to find "vacuum", you look it up and jump to the page. A B-tree index, the default in Postgres, keeps values in sorted order, so it can handle equality checks, ranges, and sorting.

## When it helps

Suppose you have a table of orders with a few million rows, and you run:

```sql
SELECT * FROM orders WHERE customer_id = 4821;
```

Without an index on `customer_id`, Postgres has to read every row. With one, it can go straight to the matching rows. The bigger the table and the more selective the filter, the bigger the gain.

Check the plan with `EXPLAIN ANALYZE` rather than guessing:

```sql
CREATE INDEX idx_orders_customer_id ON orders (customer_id);
EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 4821;
```

You should see an index scan in the output, though the planner may still choose a sequential scan if it thinks that is cheaper.

## When it does not help

An index on a column where most rows share the same value, such as a `status` column with three values across ten million rows, rarely helps for a filter that matches most of the table. The planner will often ignore it.

Queries that wrap the column in a function also skip a plain index. `WHERE lower(email) = 'a@example.com'` cannot use an index on `email`, but an expression index on `lower(email)` can.

## The costs

Every index has to be updated when rows change. Inserts, updates, and deletes become slower, and each index takes disk space. An index you never use is pure overhead. The `pg_stat_user_indexes` view shows how often each index is scanned, which is a good place to start when you are cleaning up.

## A rule of thumb

Index the columns that appear in your `WHERE`, `JOIN`, and `ORDER BY` clauses for your busiest queries, and then measure. Do not add an index for every column you might one day filter on.
