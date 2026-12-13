# Hacer dump de la base (genera una carpeta database/ferreteria_pos_init.sql) incluye estructura e inserts

mkdir -p database
sudo docker exec ferreteria_mysql mysqldump -u root -proot \
  --databases ferreteria_pos \
  --routines \
  --triggers \
  --events \
  --single-transaction \
  --set-gtid-purged=OFF \
  --default-character-set=utf8mb4 \
  > database/ferreteria_pos_init.sql

# Crear contenedor con nombre ferreteria_mysql contraseña y usuario root, allowPublicKeyRetrieval = true.
# ¡Ejecutar en una terminal ubicada en el mismo lugar que donde esta ubicado el dump!

sudo docker run -d --name ferreteria_mysql --restart unless-stopped -p 3306:3306 -e MYSQL_ROOT_PASSWORD="root" -e MYSQL_DATABASE="ferreteria_pos" --memory="1536m" --memory-swap="2g" -v ferreteria_mysql_data:/var/lib/mysql mysql:9.7.4 && until docker exec ferreteria_mysql mysqladmin ping -h 127.0.0.1 -u root -proot --silent 2>/dev/null; do sleep 2; done && docker exec -i ferreteria_mysql mysql -u root -proot < database/ferreteria_pos_init.sql