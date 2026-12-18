# Panduan Deploy CloudConsole (Ubuntu 24.04 + aaPanel Apache + Docker Compose)

Panduan ini disusun khusus untuk VPS **Ubuntu 24.04** dengan **aaPanel** yang sudah menjalankan **Apache**, **MySQL (3306)**, **MariaDB (13306)**, dan **Docker**.

Seluruh stack aplikasi (`app`, `worker`, `postgres`, `redis`) berjalan terisolasi di dalam **Docker Compose** (tidak mengganggu MySQL/MariaDB aaPanel), sementara **Apache aaPanel** bertindak sebagai reverse proxy HTTPS untuk subdomain `console.<domain-anda>`.

---

## 1. Siapkan Project & `.env` di VPS

Masuk ke folder project di VPS (misal `/www/wwwroot/console.yourdomain.com` atau `/opt/cloud-consolev2`):

```bash
cp .env.example .env
```

Generate secret yang wajib diisi:

```bash
openssl rand -base64 32   # pakai untuk AUTH_SECRET dan CRON_SECRET
openssl rand -hex 32      # pakai untuk ENCRYPTION_KEY
```

Edit `.env` dan sesuaikan bagian penting berikut (ganti `yourdomain.com` dengan domain Anda):

```dotenv
POSTGRES_USER=cloudconsole
POSTGRES_PASSWORD=isi-password-postgres-yang-kuat
POSTGRES_DB=cloud_console

AUTH_SECRET="hasil-openssl-base64-1"
ENCRYPTION_KEY="hasil-openssl-hex"
CRON_SECRET="hasil-openssl-base64-2"

NEXTAUTH_URL="https://console.yourdomain.com"
NEXT_PUBLIC_APP_URL="https://console.yourdomain.com"
ALLOWED_ORIGINS="console.yourdomain.com"

APP_PORT="3000"
```

> **Catatan:** Port `3000` hanya di-bind ke `127.0.0.1:3000` (`docker-compose.yml`), sehingga tidak terbuka langsung ke internet dan tidak bentrok dengan MySQL (`3306`), MariaDB (`13306`), maupun Apache (`80`/`443`). Jika port `3000` di host sudah dipakai aplikasi lain, ubah `APP_PORT` di `.env` (misal `3001`).

---

## 2. Build & Jalankan Container Docker Compose

```bash
docker compose up -d --build
```

Urutan yang otomatis dijalankan oleh `docker-compose.yml`:
1. `postgres` & `redis` menyala dan dicek healthcheck.
2. `migrate` menjalankan `npx prisma migrate deploy` hingga selesai.
3. `app` (Next.js standalone di `127.0.0.1:3000`) dan `worker` (BullMQ `vpnWorker` + cron heartbeat/billing) berjalan otomatis.

Cek status & log container:

```bash
docker compose ps
docker compose logs -f app worker
```

Pastikan healthcheck lokal merespons `ok`:

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

### Seed Data Awal (Opsional / Pertama Kali)

Jika ingin mengisi region, plan, blueprint, dan akun demo awal:

```bash
docker compose run --rm --no-deps worker npm run db:seed
```

> Segera ubah password akun `admin@cloudconsole.dev` setelah login pertama di production.

---

## 3. Konfigurasi Apache Reverse Proxy di aaPanel

1. Di **aaPanel** -> **Website** -> **Add site**:
   - **Domain name**: `console.yourdomain.com`
   - **Database**: `No database`
   - **PHP version**: `Static` (karena di-proxy ke Docker)
2. Aktifkan **SSL** (Let's Encrypt) pada tab **SSL** di site tersebut, lalu aktifkan **Force HTTPS**.
3. Pastikan modul Apache berikut aktif (di aaPanel -> App Store -> Apache -> Config / modules, biasanya sudah aktif):
   - `mod_proxy`
   - `mod_proxy_http`
   - `mod_proxy_wstunnel`
   - `mod_headers`
4. Buka pengaturan site `console.yourdomain.com` -> **Reverse proxy** -> **Add reverse proxy** (atau edit **Config** VirtualHost Apache di tab **Config**):
   - **Proxy name**: `cloudconsole`
   - **Target URL**: `http://127.0.0.1:3000`
   - **Sent Domain**: `$host` (atau biarkan `ProxyPreserveHost On` di config)

Pastikan di blok VirtualHost HTTPS (`:443`) pada **Site Config** aaPanel terdapat directive berikut:

```apache
ProxyPreserveHost On
RequestHeader set X-Forwarded-Proto "https"
RequestHeader set X-Forwarded-Port "443"

ProxyPass / http://127.0.0.1:3000/
ProxyPassReverse / http://127.0.0.1:3000/
```

Simpan konfigurasi lalu reload/restart Apache dari aaPanel (atau `systemctl reload apache2`).

---

## 4. Perintah Maintenance Harian

| Kebutuhan | Perintah |
|---|---|
| Cek status container | `docker compose ps` |
| Lihat log aplikasi & worker | `docker compose logs -f app worker` |
| Update kode & rebuild | `git pull && docker compose up -d --build` |
| Jalankan migrasi manual | `docker compose run --rm worker npx prisma migrate deploy` |
| Jalankan billing cycle manual | `docker compose exec worker npm run billing:run` |
| Stop semua container | `docker compose down` |
