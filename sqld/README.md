# libSQL (`sqld`) Service

This container runs the libSQL HTTP server used for local development.

- Image: `ghcr.io/libsql/sqld:latest`
- Ports: `8080` (HTTP API)
- Data: persisted to the `sqld-data` Docker volume

## Useful Commands

```bash
# open an interactive shell inside the container
docker compose exec sqld /bin/sh

# inspect current databases
curl http://localhost:8080/v1/json -d '{"statements":[{"q":"select name from sqlite_master"}]}'
```

Configuration is managed through `docker-compose.yml`; update environment variables or command flags there if you need TLS or authentication.
