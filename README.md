# Nestly-next-project

A hostel and PG operations assessment product built with Next.js, React, Tailwind CSS, and PostgreSQL.

## Features

- Portfolio, property, room, and bed inventory
- Resident onboarding, CSV import/export, check-in, notice/reactivation, room/property transfers, and checkout
- Monthly invoice generation with duplicate-cycle protection
- Payment recording, partial invoice allocation, and balance reconciliation
- Expense recording and operating expense export
- Maintenance requests and resolution tracking
- Room maintenance blocks with occupied/reserved-room safeguards and sellable-bed occupancy reporting
- Attendance, leave requests/approvals, and visitor entry/exit register
- Resident-facing announcements and organization settings
- Responsive management interface and persistent PostgreSQL data

## API structure

API handlers are grouped by resource under `src/app/api`. `GET /api/overview` is the dashboard aggregation endpoint; resource handlers can also be called independently. API records keep the existing `snake_case` response fields, date-only values use `YYYY-MM-DD`, and timestamps use ISO 8601.

| Resource | Route | Methods |
| --- | --- | --- |
| Overview | `/api/overview` | `GET` |
| Properties | `/api/properties` | `GET`, `POST` |
| Rooms | `/api/rooms` | `GET`, `POST`, `PATCH` |
| Residents | `/api/residents` | `GET`, `POST`, `PATCH` |
| Payments | `/api/payments` | `GET`, `POST` |
| Invoices | `/api/invoices` | `GET`, `POST` |
| Complaints | `/api/complaints` | `GET`, `POST`, `PATCH` |
| Expenses | `/api/expenses` | `GET`, `POST` |
| Attendance | `/api/attendance` | `GET`, `POST` |
| Leave requests | `/api/leaves` | `GET`, `POST`, `PATCH` |
| Visitors | `/api/visitors` | `GET`, `POST`, `PATCH` |
| Announcements | `/api/announcements` | `GET`, `POST` |
| Settings | `/api/settings` | `GET`, `PUT` |
| Resident import | `/api/import` | `POST` |

Routes use Prisma Client with the PostgreSQL driver adapter. The database models and table mappings are defined in `prisma/schema.prisma`; run `npm run db:migrate` to synchronize them with the configured database.

## Development phases

1. **Foundation and experience:** scaffold Next.js, design the responsive management dashboard, inventory, and navigation.
2. **Core workflows:** add PostgreSQL-backed property, room, resident lifecycle and transfers, payment, invoice, expense, and maintenance operations.
3. **Operations and reliability:** add attendance, leave, visitor, announcement, import/export, input validation, and local smoke tests.

## Run locally with PostgreSQL

1. Create a PostgreSQL database and user. For AWS RDS, allow network access from your development machine in the database security group. Prefer private networking; do not expose the database publicly unless necessary.
2. Copy `.env.example` to `.env.local` and set `DATABASE_URL` to your PostgreSQL connection string.
3. For RDS TLS, set `DATABASE_SSL=true` and `DATABASE_SSL_CA` to the path of the AWS RDS CA bundle. Keep credentials and certificates out of Git.
4. Install dependencies, apply the schema, and load sample data:

   ```bash
   npm install
   npm run db:migrate
   npm run db:seed
   npm run dev -- -p 3010
   ```

5. Open `http://localhost:3010`.

The Prisma schema push is repeatable. The seed script is also repeatable: it inserts sample properties, rooms, residents, payments, complaints, expenses, attendance, a leave request, a visitor, an announcement, and settings without duplicating them or overwriting existing room/resident records. Use a disposable database for assessment demo data.

The previous local SQLite file is left untouched; its records are not automatically copied to PostgreSQL. The seed script adds fictional demo records to the PostgreSQL database.

`DATABASE_SSL` defaults to disabled for local PostgreSQL. Enable certificate-validated TLS for remote databases such as RDS; provide the current AWS RDS CA bundle using `DATABASE_SSL_CA`.

## Production

```bash
npm run build
npm start
```

Set `DATABASE_URL`, `DATABASE_SSL`, and `DATABASE_SSL_CA` in the hosting environment. Apply `npm run db:migrate` before starting the application.

## Verify

```bash
npm run lint
npm run build
```

## Scope note

This is a functional assessment MVP, not a production-ready implementation of every PRD requirement. Authentication, staff/property authorization, tenant isolation, resident/guardian portals, document storage, payment-gateway integration, deposit settlement, offline mode, integrations, subscriptions, and advanced institutional safeguarding still need design, implementation, and security testing. The included seed data is fictional; do not use real resident or payment data in a demo database.
