# Docker Compose for Local Development: A Practical Introduction

If you already know how to build and run a single container, you have probably hit the point where one container is not enough. Your app needs a database. Then a cache. Then maybe a queue. Running each with its own long `docker run` command gets tedious fast. Docker Compose solves this by letting you describe your whole local environment in one file.

## What Compose does

Compose reads a `compose.yaml` file that lists your services, such as a web app, a Postgres database and Redis. It then creates a network for them, starts them in the right order, and lets you stop everything with one command.

## A minimal example

Here is a file for a Node app that uses Postgres:

```yaml
services:
  web:
    build: .
    ports:
      - "3000:3000"
    environment:
      DATABASE_URL: postgres://app:secret@db:5432/app
    depends_on:
      - db
    volumes:
      - .:/usr/src/app

  db:
    image: postgres:16
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: secret
      POSTGRES_DB: app
    volumes:
      - dbdata:/var/lib/postgresql/data

volumes:
  dbdata:
```

Start it with:

```
docker compose up
```

A few things are worth noticing.

**Services find each other by name.** The web app connects to `db`, not `localhost`. Compose puts both on a shared network where each service name resolves to the right container.

**Bind mounts give you live reload.** The line `.:/usr/src/app` maps your source folder into the container, so edits on your machine show up immediately.

**Named volumes keep your data.** Without `dbdata`, your database would vanish whenever the container is removed.

## Everyday commands

| Command | What it does |
| --- | --- |
| `docker compose up -d` | Start in the background |
| `docker compose logs -f web` | Follow one service's logs |
| `docker compose exec db psql -U app` | Open a shell in a running service |
| `docker compose down` | Stop and remove containers |
| `docker compose down -v` | Same, and delete volumes |

## Common pitfalls

- **`depends_on` does not wait for readiness.** It only controls start order. If your app crashes because the database is not accepting connections yet, add a `healthcheck` and use `condition: service_healthy`.
- **Secrets in the file.** The passwords above are fine for local use. Do not commit real credentials. Use an `.env` file that is listed in `.gitignore`.
- **Stale images.** After changing a Dockerfile, run `docker compose up --build`.

## When to move on

Compose is a good fit for local development and small deployments. If you need rolling updates across many machines, you will eventually want an orchestrator such as Kubernetes. But for getting a new teammate productive in ten minutes, a single `docker compose up` is hard to beat.
