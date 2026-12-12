# E-store

The scaffold includes an ASP.NET Core API, a React storefront, and SQL Server for local development.

## Test automatic invoices on WhatsApp

1. In Meta's WhatsApp API Setup, copy the test sender's **Phone number ID** and access token into `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` in the Git-ignored `.env`. Add and verify a test recipient in Meta. Put that number in `WHATSAPP_TEST_RECIPIENT` as international digits, such as `968XXXXXXXX`. [Meta WhatsApp overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/)
2. From that recipient's WhatsApp account, send a message to the test business number to open a customer service window for the text invoice. Put the current UTC time into `WHATSAPP_TEST_FROM_UTC` using `yyyy-MM-ddTHH:mm:ssZ`. You can get the value in PowerShell with `[DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'")`.
3. Apply the migration with `docker compose run --build --rm api --migrate`, then run `docker compose up -d api`.
4. Place a new order using the verified recipient's number. Cash-on-delivery invoices are eligible after checkout, and online invoices after Thawani confirms payment. The API checks every 15 seconds and sends an itemized text invoice to that single test recipient.

Use `docker compose logs api` to check whether Meta accepted the invoice. If Meta rejects the request, fix the test setup and place a fresh test order. The worker records one attempt per order to avoid duplicate messages when the outcome is uncertain. Leave the WhatsApp values blank to disable the test.

## Start the store with Docker

Install and start Docker Desktop with Linux containers enabled. Run the commands below from the repository root in PowerShell. Docker Compose builds the API and storefront from their Dockerfiles and starts SQL Server.

```powershell
docker version
docker compose version
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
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

Check container status with `docker compose ps`. To follow logs, use `docker compose logs -f`. Press Ctrl+C to exit the log viewer while the store keeps running.

## Shut down the store

Stop the containers and keep them for the next session.

```powershell
docker compose stop
```

Resume with `docker compose start`. To stop and remove the containers and the Compose network, use:

```powershell
docker compose down
```

Both shutdown commands preserve SQL Server data and uploaded photos in the `sql-data` and `product-photos` volumes. Use `docker compose up --build -d` to start after `down` or rebuild after editing source files.

## Store admin

Set `STORE_ADMIN_PASSWORD` in `.env` to a unique password of at least 16 characters. Rebuild the containers, run the migration command above, and open http://localhost:5173/admin. The local demo uses one password-based admin account.

Use **Products** to add and edit products, update inventory, and upload or reorder photos. Uploaded files persist in the `product-photos` volume. Use **Shipments** to add shipment companies and their OMR prices, select a carrier, and update shipment status manually. The store assigns sequential shipment references such as `SHP-000001`. The **Dashboard** shows 14 UTC days of orders and order value in OMR.

## Guest checkout

Open http://localhost:5173, add products to the cart, and enter delivery details. Select an Oman governorate and wilaya, enter the address and directions, and choose a shipment company. The delivery fee comes from the selected company. Choose **Cash on delivery** or **Online payment · Thawani sandbox** before selecting **Place order**. The order number appears on confirmation. The order and its shipment status are available in the admin panel.

## Demo categories and SKUs

Run `docker compose run --build --rm api --migrate --seed-demo` to load the sample catalog and photos. The catalog includes Clothing (`clo`), Home & Living (`hom`), Kitchen (`kit`), Stationery (`sta`), Tech (`tec`), and Accessories (`acc`). New products get the next SKU for their category, such as `clo-001`. An existing product keeps its assigned SKU if you move it to another category.
## Gift studio

Open http://localhost:5173/gifts to build a gift box, browse gift suggestions, shop the mug and notebook in the hero photo, or copy a shareable wishlist. A gift message added with a box appears in checkout and in the admin packing details. Wishlist links use the current store address and contain product IDs only.

## Thawani sandbox

Keep the sandbox secret and publishable keys in the Git-ignored `.env` as `THAWANI_SECRET_KEY` and `THAWANI_PUBLISHABLE_KEY`. Set `STORE_PUBLIC_ORIGIN` to the storefront origin that the shopper can open after payment. The default is `http://localhost:5173`. Use an HTTPS storefront origin if Thawani rejects a local return URL. [Thawani developer portal](https://thawani.om/developers)

After saving the keys, run `docker compose up -d api` to load the updated configuration. With both sandbox keys configured, choose a shipment company and select **Online payment · Thawani sandbox** at checkout, then select **Place order** to open Thawani's hosted test checkout. The API verifies the session ID, order reference, total, and currency before releasing a paid online order for fulfillment. **Cash on delivery** is available with or without sandbox keys.

### Run a sandbox checkout test

1. For local testing, use the published UAT keys in the **Secret and Publishable Keys** section and load them into the API as described above. [Thawani sandbox credentials](https://thawani-technologies.stoplight.io/docs/thawani-ecommerce-api/5534c91789a48-thawani-e-commerce-api#secret-and-publishable-keys)
2. Add a product to the cart, enter sample delivery details, and place the order using online payment. If the browser stays on the receipt, select **Continue to Thawani sandbox**.
3. Enter the documented approval test card ending in `4242` with a future expiry and use the test OTP when prompted. After returning to the store, confirm that tracking shows **Placed** and **Payment confirmed**. [Thawani test cards and OTP](https://thawani-technologies.stoplight.io/docs/thawani-ecommerce-api/7c0f75e1668d7-thawani-test-card)
