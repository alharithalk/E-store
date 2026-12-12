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

The migration command creates the catalog and order tables. Run it again after adding a migration and rebuilding the API image.

To also insert demo categories, products, image metadata, and a sample order, run:

```powershell
docker compose run --rm api --migrate --seed-demo
```

The seed is safe to rerun. The sample order uses OMR. The bundled placeholder images are available at `http://localhost:8080/demo/mug.png`, `/demo/mug-side.png`, and `/demo/notebook.png`.

```powershell
docker compose ps
docker compose logs -f
docker compose down
```

SQL Server data persists in the `sql-data` volume across restarts. Rebuild the affected service with `docker compose up --build -d` after editing its source.

## Store admin

Set `STORE_ADMIN_PASSWORD` in `.env` to a unique password of at least 16 characters. Rebuild the containers, run the migration command above, and open http://localhost:5173/admin. The local demo uses one password-based admin account.

Use **Products** to add and edit products, update inventory, and upload or reorder photos. Uploaded files persist in the `product-photos` volume. Use **Shipments** to add shipment companies and their OMR prices, select a carrier, and update shipment status manually. The store assigns sequential shipment references such as `SHP-000001`. The **Dashboard** shows 14 UTC days of orders and order value in OMR.

## Guest checkout

Open http://localhost:5173, add products to the cart, and enter delivery details to place a local order. Checkout uses payment on delivery. Select an Oman governorate and wilaya, enter the address and directions, and choose a shipment company. Its configured price is used for the delivery fee. The order number appears on confirmation. The order and its shipment status are available in the admin panel.

## Demo categories and SKUs

Run `docker compose run --build --rm api --migrate --seed-demo` to load the sample catalog and photos. The catalog includes Clothing (`clo`), Home & Living (`hom`), Kitchen (`kit`), Stationery (`sta`), Tech (`tec`), and Accessories (`acc`). New products get the next SKU for their category, such as `clo-001`. An existing product keeps its assigned SKU if you move it to another category.
## Gift studio

Open http://localhost:5173/gifts to build a gift box, browse gift suggestions, shop the mug and notebook in the hero photo, or copy a shareable wishlist. A gift message added with a box appears in checkout and in the admin packing details. Wishlist links use the current store address and contain product IDs only.

## Thawani sandbox

Keep the sandbox secret and publishable keys in the Git-ignored `.env` as `THAWANI_SECRET_KEY` and `THAWANI_PUBLISHABLE_KEY`. Set `STORE_PUBLIC_ORIGIN` to the storefront origin that the shopper can open after payment. The default is `http://localhost:5173`. Use an HTTPS storefront origin if Thawani rejects a local return URL. [Thawani developer portal](https://thawani.om/developers)

Run `docker compose run --build --rm api --migrate`, then `docker compose up --build -d api frontend`. Checkout offers sandbox card payment when both keys are configured. Payment on delivery is also available. The API polls Thawani for the final result and only releases an online order for fulfillment after the session ID, order reference, total, and currency match the verified payment.
