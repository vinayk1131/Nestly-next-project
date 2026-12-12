# Nestly

Nestly is a hostel and PG operations dashboard built with Next.js, React, and MongoDB. Staff can manage properties, rooms, residents, payments, invoices, maintenance, and daily operations from one web application.

## Prerequisites

- Node.js 20.9 or newer and npm
- A MongoDB Atlas cluster, or a local MongoDB replica set
- Git

MongoDB transactions are used for workflows that update related records, so the MongoDB deployment must support transactions. Atlas clusters support this. A standalone `mongod` instance does not.

## Clone and Run Locally

Clone the repository and install the locked dependencies:

```bash
git clone https://github.com/vinayk1131/Nestly-next-project.git
cd Nestly-next-project
npm ci
```

Create `.env.local` from the example:

```bash
cp .env.example .env.local
```

Edit `.env.local` and set `MONGODB_URI` to a MongoDB database reserved for Nestly. For example, use the `nestly` database name in your Atlas URI, not another application's database. Keep this file private and never commit real credentials.

Start the development server:

```bash
npm run dev -- -p 3010
```

Open [http://localhost:3010](http://localhost:3010).

You can optionally add fictional sample records first:

```bash
npm run db:seed
```

The seed is repeatable and avoids duplicating its demo records. Use a disposable database for demos. It does not import data from PostgreSQL or SQLite.

## How Staff Use Nestly

1. In **Properties**, create each hostel or PG.
2. In **Rooms & Beds**, add rooms to a property and set rent and capacity.
3. In **Residents**, add residents and assign their property and room. New residents start as `Pending`; use **Check in** when they move in.
4. Use resident actions to transfer rooms, give notice, check out, or reactivate residents. Room occupancy and allocation history are updated with these actions.
5. In **Finance**, generate monthly invoices, record payments, and add expenses. Completed payments are applied to the resident's oldest unpaid invoices first.
6. In **Maintenance**, create and track resident complaints.
7. In **Daily operations**, record attendance, review leave requests, and register visitor entry and exit.
8. Use **Announcements**, **Reports**, and **Settings** for resident notices, operational summaries/CSV exports, and organization preferences.

The dashboard loads its data from `GET /api/overview`. Other API routes can be used independently.

## Architecture

```mermaid
flowchart LR
  Browser["Browser dashboard<br/>Next.js + React"] --> Routes["Next.js API routes"]
  Routes --> Db["Mongoose connection and models"]
  Db --> Mongo[("MongoDB")]
  Routes -->|Large CSV job ID| Queue["RabbitMQ"]
  Queue --> Worker["Import worker"]
  Worker --> Mongo
  Worker --> Mail["SMTP completion email"]
```

- `src/app/page.tsx` contains the dashboard UI and browser interactions.
- `src/app/api/*/route.ts` contains resource-based API handlers.
- `src/lib/db.ts` caches the Mongoose connection, provides transaction sessions, validates ObjectIds, and serializes MongoDB documents for API responses.
- `src/lib/models.ts` defines Mongoose schemas, collection names, defaults, and indexes.
- `scripts/seed.ts` loads fictional demo records.
- `scripts/import-worker.ts` processes large CSV imports outside the web request.

MongoDB ObjectIds are exposed as string `id` values. API records use `snake_case` fields; date-only values are returned as `YYYY-MM-DD`, while timestamps use ISO 8601.

## Background CSV Imports

Small imports use the normal preview and commit flow. Files at least 1 MiB **or** containing more than 1,000 records are queued for background processing. The maximum is 8 MiB and 20,000 records.

Large imports require all of the following:

- MongoDB configured through `MONGODB_URI`
- RabbitMQ reachable through `AMQP_URL`
- SMTP configured on the server
- The separate worker process running

The CSV is saved in a MongoDB import-job document, validated and imported in batches, then cleared after processing. Job status and a capped set of row errors remain available to the dashboard. The worker emails the address entered in the import dialog.

For local development, RabbitMQ can be started with Docker:

```bash
docker run -d --name nestly-rabbitmq --restart unless-stopped -p 5672:5672 rabbitmq:4-alpine
```

Configure these values in `.env.local` to enable queued imports:

```dotenv
AMQP_URL=amqp://guest:guest@localhost:5672
IMPORT_QUEUE_NAME=resident-imports
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-sender@gmail.com
SMTP_PASS=your-mail-provider-app-password
SMTP_FROM_NAME=Nestly
```

You can instead provide `SMTP_PASSWORD` instead of `SMTP_PASS`, and set `SMTP_FROM` explicitly instead of using `SMTP_FROM_NAME` plus `SMTP_USER`. Use one value per environment variable; duplicate or blank entries can cause confusing configuration.

Run the app and worker in separate terminals:

```bash
npm run dev -- -p 3010
npm run worker
```

Without RabbitMQ and SMTP, small imports still work; large imports return a configuration error. The worker must be run as a separate supervised process in production.

## API Routes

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
| Resident import | `/api/import` | `GET`, `POST` |

## Production and EC2

Build and run the production server:

```bash
npm ci --include=dev
npm run build
npm start -- -p 3000
```

Set `MONGODB_URI` in the server's environment before starting the app. For large imports, configure RabbitMQ and SMTP and run `npm run worker` as a separate supervised service with the same environment.

If the EC2 instance already has a service on port 3000, identify it before stopping anything. You can run Nestly on another port, for example:

```bash
npm start -- -p 3001
```

Then allow the selected port in the EC2 security group, preferably only from your IP. Use `http://SERVER_IP:PORT` unless you have separately configured a domain and TLS proxy. On a 1 GiB `t3.micro`, Next.js development mode or the production build can run out of memory; use production mode and check available memory and disk before building.

## Troubleshooting

- **`next: not found` or `tsc` missing:** dependencies were not installed successfully. Run `npm ci --include=dev`; don’t run `npx tsc` before installing project dependencies.
- **`npm ci` is killed:** the instance may be out of memory. Check `free -h` and `df -h /`; consider temporary swap if disk space permits.
- **Build reports a TypeScript failure:** capture the full diagnostic after `Failed to type check`; it names the file and error. The heading alone is not enough to diagnose it.
- **Port is already in use:** inspect the listener with `sudo ss -lptn 'sport = :3000'`. Verify its process before stopping it; don’t remove another app's files or database.
- **Dashboard does not load data:** check the server logs and verify that `MONGODB_URI` is correct, the MongoDB database user has access, and Atlas network access allows the EC2 server.
- **Large import cannot be queued:** verify RabbitMQ is running, SMTP variables are populated once, and `npm run worker` is running.

## Verification

```bash
npm run lint
npx tsc --noEmit --pretty false
npm run build
```

## Security and Scope

This is a functional assessment MVP, not a production-ready hostel platform. Authentication, staff/property authorization, tenant isolation, resident/guardian portals, document storage, payment gateway integration, deposit settlement, and other advanced operational safeguards are not implemented. Do not expose the app publicly or use it for real resident or payment data until access control and security have been designed and tested. Keep `.env.local` and all credentials out of Git.