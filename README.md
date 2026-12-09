# E-store

The scaffold includes an ASP.NET Core API, a React storefront, and SQL Server for local development.

## Start the store

Install and start Docker Desktop with Linux containers enabled. From the repository root in PowerShell, verify Docker and create your local configuration.

```powershell
docker version
docker compose version
Copy-Item .env.example .env
```

Set `SQL_SERVER_PASSWORD` in `.env` before starting the stack. For local development, use a unique password of at least 16 characters with uppercase and lowercase letters, numbers, and an exclamation mark. Wrap the value in single quotes in the file.

```powershell
docker compose up --build -d
docker compose run --rm api --migrate
```

- Storefront at http://localhost:5173
- API health endpoint at http://localhost:8080/health

The migration command creates the initial `Products` table. Run it again after adding a migration and rebuilding the API image.

```powershell
docker compose ps
docker compose logs -f
docker compose down
```

SQL Server data persists in the `sql-data` volume across restarts. Rebuild the affected service with `docker compose up --build -d` after editing its source.
