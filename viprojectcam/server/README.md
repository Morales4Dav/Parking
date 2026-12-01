# Servidor de Viprojectcam

Usuarios reales, proyectos compartidos, comentarios (feedback) y catálogo protegido por sesión.
Solo usa módulos integrados de Node.js: **no hace falta `npm install` en el servidor**.

- Requisito: **Node.js 22.13 o superior** (`node -v`). Si no se puede instalar, ver «Con Docker».
- Datos: una base SQLite en `data/viprojectcam.db` (usuarios, proyectos, comentarios) y el catálogo en `data/catalog.json`.

## Generar el paquete (en el equipo de desarrollo)

```bash
bash scripts/package_server.sh
```

Crea `viprojectcam-servidor.tar.gz` con `server/`, `dist/` (la app) y `data/catalog.json`.
**Lleva el catálogo interno: no publicarlo.**

## Instalar en el servidor

```bash
scp -P PUERTO viprojectcam-servidor.tar.gz usuario@IP:/tmp/
ssh -p PUERTO usuario@IP
sudo tar -xzf /tmp/viprojectcam-servidor.tar.gz -C /opt
sudo useradd --system --home /opt/viprojectcam viprojectcam
sudo chown -R viprojectcam: /opt/viprojectcam
sudo cp /opt/viprojectcam/server/viprojectcam.service /etc/systemd/system/
sudo nano /etc/systemd/system/viprojectcam.service   # ADMIN_EMAILS, PORT…
sudo systemctl daemon-reload
sudo systemctl enable --now viprojectcam
sudo systemctl status viprojectcam
```

Abrir `http://IP:8080` (o el puerto elegido) y registrarse con el email puesto en `ADMIN_EMAILS`: esa cuenta será administradora.
Si no se pone `ADMIN_EMAILS`, el primer usuario que se registre será el administrador.

## Variables

| Variable | Por defecto | Para qué |
|---|---|---|
| `PORT` | 8080 | Puerto |
| `DATA_DIR` | `server/data` | Base de datos y catálogo |
| `STATIC_DIR` | `dist` | La app compilada |
| `ADMIN_EMAILS` | — | Emails que al registrarse son administradores |
| `ALLOWED_EMAIL_DOMAINS` | visiotechsecurity.com, visiotech.es, visiotech.com | Dominios que pueden registrarse solos |
| `COOKIE_SECURE` | 0 | 1 si se sirve por HTTPS |

## Actualizar

Generar un paquete nuevo, copiarlo y:

```bash
sudo systemctl stop viprojectcam
sudo tar -xzf /tmp/viprojectcam-servidor.tar.gz -C /opt   # no toca data/viprojectcam.db
sudo chown -R viprojectcam: /opt/viprojectcam
sudo systemctl start viprojectcam
```

El paquete trae `data/catalog.json`: al descomprimir se actualiza el catálogo; la base de datos no se toca.

## Copia de seguridad

Basta con copiar `data/viprojectcam.db` (mejor con el servicio parado, o con `sqlite3 viprojectcam.db ".backup copia.db"`).

## Con Docker

```bash
docker build -t viprojectcam -f server/Dockerfile .
docker run -d --name viprojectcam -p 8080:8080 -v /opt/viprojectcam/data:/app/data \
  -e ADMIN_EMAILS=tu.email@visiotechsecurity.com viprojectcam
```

## Seguridad

- Contraseñas con scrypt; sesiones en cookie HttpOnly (SameSite=Strict), 30 días.
- Máximo 10 intentos fallidos de contraseña por IP cada 10 minutos.
- El registro libre solo comprueba el dominio del email (no hay envío de correos): conviene que el
  servidor solo sea accesible desde la red de la empresa o la VPN. El administrador puede desactivar cuentas.
- Fase siguiente: inicio de sesión con Microsoft 365 (SSO).
