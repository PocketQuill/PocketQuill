# PocketQuill CSV · version 1

Use the downloaded blank template for the exact column order. The synthetic sample shows every record type. An AI can generate a synthetic file from this guide and the template without access to any private record. Keep real records local. Omit bank credentials, passwords, keys, and full card, account or routing numbers from every field, including notes.

## File and update rules

- UTF-8, comma-delimited, first row is the exact version 1 header. Use one line per record. Quote fields with a comma, double quote or newline and double any double quotes inside a field. Multiline notes are supported. Use one value per column, with unused columns empty.
- Every data row needs version 1, its exact record_type and a stable unique id. IDs use 1–80 letters, digits, underscores or hyphens, beginning with a letter or digit. The settings ID is always settings. Reference IDs are case-sensitive.
- Import previews additions, conflicting updates, unchanged records and rejected rows. Updates require opting in. An empty optional cell clears that field in a selected update. Omitted records stay in the vault. Keep every matching ID unchanged when updating a record. Parent rows can appear before or after children.
- Dates use YYYY-MM-DD. Monetary fields use bare signed decimal notation such as -25.60, 120.00 or 0, with at most two fractional digits and no thousands separators. Blank means unknown or absent. Zero means a known zero. For transactions, money out and card purchases are negative. Money in and card payment credits are positive. A credit-card balance is the amount owed. A negative card balance means a credit. Debt balances, credit limits and minimum payments are nonnegative. Calendar amounts are entered as displayed. APRs are percentage points from 0 to 1000, such as 19.99 for 19.99%.
- On export, text starting with a spreadsheet formula marker (=, +, -, @), a leading tab or line break, or an apostrophe is prefixed with an apostrophe. This also applies when leading whitespace precedes a marker. The importer reverses one such prefix. To preserve a literal apostrophe before a marker when generating the file, double the leading apostrophe. Raw exports are readable finance records.
- Amounts belong to one vault currency. Imported numbers are never converted. Card and account balances are entered or updated explicitly. Importing transactions does not calculate statement or current balances.

## Record types

| record_type | Required beyond version, record_type, id | Optional fields and meanings |
| --- | --- | --- |
| settings | currency, lock_minutes, active_layout | Use id settings. Currency is USD, CAD, EUR, GBP, AUD, NZD, CHF, SGD, MXN, BRL or INR. Lock delay is 1–60 minutes. active_layout points to a dashboard_layout. A new vault already has settings. Select updates if replacing them. |
| account | name, kind | balance and updated_at. Use a nickname. kind is checking, savings, cash, credit or other. For credit accounts put card balance in card_details. |
| card_details | parent_id, updated_at | parent_id references a credit account. Each credit account may have one card_details row. Optional balance, statement_balance, credit_limit, purchase_apr, promo_apr, promo_expiration, minimum_payment and due_date. |
| transaction | parent_id, date, name, amount, status | parent_id references an account. category_id references a category. notes is free text. bank_ref is an optional bank-provided stable transaction reference unique within that account. source_key and fingerprint are import metadata. duplicate_of points to a possible duplicate transaction. Leave source_key, fingerprint and duplicate_of blank for newly generated rows. To round-trip existing records copy those fields unchanged. match_id links the other transaction in a transfer or card payment. Both rows must reciprocate the IDs, use different accounts, be approved and have equal, nonzero, opposite amounts. status is review, approved or dismissed. Dismissed rows preserve import history and stay out of dashboard totals. |
| category | name | Refer to it from transaction.category_id. |
| debt | name, status, certainty | name means original creditor. Optional parent_id links the original account, which can have one linked debt. Optional owner, agency, balance, last_payment, case_ref and deadline. status is active_collection, delinquent, charged_off, not_referred, not_pursued, paid_off or historical. certainty is confirmed, disputed or unverified. A paid_off row stays visible in history and is excluded from outstanding totals. |
| call_note | parent_id, date, notes | parent_id references the debt. Use a different stable ID for each dated note. |
| legal_note | parent_id, date, notes | parent_id references the debt. Use a different stable ID for each dated note. |
| calendar_item | name, date | Optional amount and notes. Card due dates, promo expirations and active debt deadlines already appear in the calendar automatically. |
| dashboard_layout | name, config | config is a JSON array of exactly four objects in display order. Each has only key and mode. Use each of cash, spending, cards and debt once. Each mode is summary or chart. |
| bank_mapping | parent_id, name, config | parent_id references the bank account or card. config is JSON. Use the format below. This is optional for app setup. |

Example dashboard config (before CSV quoting)

    [{"key":"cash","mode":"summary"},{"key":"spending","mode":"chart"},{"key":"cards","mode":"summary"},{"key":"debt","mode":"summary"}]

Example bank mapping config (before CSV quoting)

    {"date":"Date","name":"Description","amount":"Amount","debit":"","credit":"","reference":"Transaction ID","dateFormat":"ymd","amountMode":"signed","decimal":"dot","sign":"normal","delimiter":"auto"}

The date, name, amount, debit, credit and reference values are exact bank header strings, with unused columns set to empty strings. dateFormat is ymd, mdy or dmy with a four-digit year. amountMode is signed or split. In split mode at least one of debit and credit is required. If both have values in one row, at most one may be nonzero. decimal is dot or comma. sign is normal or invert. delimiter is auto, comma, semicolon or a literal tab represented by the JSON escape for a tab. For comma or semicolon use the punctuation itself. A bank template holds mapping settings and header names. Use only transaction column names.
