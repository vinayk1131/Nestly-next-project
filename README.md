# Nestly-next-project

A hostel and PG operations assessment product built with Next.js, React, Tailwind CSS, and MongoDB.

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
- Responsive management interface and persistent MongoDB data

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

Routes use Prisma Client with its MongoDB connector. MongoDB ObjectIds are used for record IDs, and the models are defined in `prisma/schema.prisma`; run `npm run db:push` to synchronize the schema and indexes with the configured database.

## Development phases

1. **Foundation and experience:** scaffold Next.js, design the responsive management dashboard, inventory, and navigation.
2. **Core workflows:** add MongoDB-backed property, room, resident lifecycle and transfers, payment, invoice, expense, and maintenance operations.
3. **Operations and reliability:** add attendance, leave, visitor, announcement, import/export, input validation, and local smoke tests.

## Run locally with MongoDB

1. Create a MongoDB Atlas cluster or a local MongoDB replica set. Prisma transactions require a replica set; Atlas configures one automatically.
2. Copy `.env.example` to `.env.local` and set `MONGODB_URI` to your MongoDB connection string. Keep credentials out of Git.
3. Install dependencies, generate Prisma Client, apply the schema, and optionally load sample data:

   ```bash
   npm install
   npx prisma generate
   npm run db:push
   npm run db:seed
   npm run dev -- -p 3010
   ```

4. Open `http://localhost:3010`.

The Prisma schema push is repeatable. The seed script is also repeatable: it inserts sample properties, rooms, residents, payments, complaints, expenses, attendance, a leave request, a visitor, an announcement, and settings without duplicating them or overwriting existing room/resident records. Use a disposable database for assessment demo data.

Existing PostgreSQL or SQLite records are not automatically copied to MongoDB. The seed script adds fictional demo records to the configured MongoDB database.

## Background resident imports

Imports up to 1 MiB and 1,000 records keep the synchronous preview-and-import flow. Larger files or record sets are queued for background processing; the current limit is 8 MiB and 20,000 records. Large imports require a RabbitMQ broker, SMTP settings, and a running worker. The completion email goes to the address entered in the import dialog.

For local development, start RabbitMQ with Docker:

```bash
docker run -d --name nestly-rabbitmq --restart unless-stopped -p 5672:5672 rabbitmq:4-alpine
```

Set `AMQP_URL`, `IMPORT_QUEUE_NAME`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, and `SMTP_USER` in `.env.local`; provide `SMTP_PASSWORD` or `SMTP_PASS`. Set `SMTP_FROM`, or let the worker build it from `SMTP_FROM_NAME` and `SMTP_USER`. Keep SMTP credentials private. Run the app and worker in separate terminals:

```bash
npm run dev -- -p 3010
npm run worker
```

In production, run `npm start` and `npm run worker` as separate supervised services with the same environment. The CSV is held in the MongoDB import-job document until processing finishes, then cleared; job status and a capped set of row errors remain available to the app.

## Production

```bash
npm run build
npm start
```

Set `MONGODB_URI` in the hosting environment. Run `npx prisma generate` and `npm run db:push` before starting the application. Configure RabbitMQ and SMTP as above to enable large background imports; without those settings, small imports still work and large imports return a clear configuration error.

## Verify

```bash
npm run lint
npm run build
```

## Scope note

This is a functional assessment MVP, not a production-ready implementation of every PRD requirement. Authentication, staff/property authorization, tenant isolation, resident/guardian portals, document storage, payment-gateway integration, deposit settlement, offline mode, integrations, subscriptions, and advanced institutional safeguarding still need design, implementation, and security testing. The included seed data is fictional; do not use real resident or payment data in a demo database.
