# SeaweedFS S3 Gateway Service

This directory documents the SeaweedFS container that provides S3-compatible blob storage for development.

- Image: `chrislusf/seaweedfs:3.68`
- Ports: `8333` (S3 gateway), `9333` (master UI), `8888` (filer API)
- Data: stored in the `seaweedfs-data` Docker volume

## Bucket Bootstrap

SeaweedFS does not create buckets automatically. After `docker compose up`, run:

```bash
aws --endpoint-url http://localhost:8333 \
  s3 mb s3://public-assets

aws --endpoint-url http://localhost:8333 \
  s3 mb s3://private-assets
```

Replace bucket names if you customize `template.env`.
