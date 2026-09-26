port := env_var_or_default("PORT", "5001")

default:
    @just --list

# Start the self-contained development server with repository-local data.
# Port 5000 is commonly occupied by macOS Control Center.
# `clean` resets database data once: empty in commercial mode, reseeded in selfhost mode.
dev mode="" clean="":
    if [ "{{mode}}" != "" ] && [ "{{mode}}" != "demo" ]; then echo "usage: just dev [demo] [clean]" >&2; exit 2; fi; if [ "{{clean}}" != "" ] && [ "{{clean}}" != "clean" ]; then echo "usage: just dev [demo] [clean]" >&2; exit 2; fi; if [ "{{mode}}" = "demo" ]; then SEED_DEMO_PASSWORD="demo1234"; export SEED_DEMO_PASSWORD; fi; if [ "{{clean}}" = "clean" ]; then DB_FORCE_RESEED="true"; export DB_FORCE_RESEED; fi; DATA_DIR="{{justfile_directory()}}/data" PORT="{{port}}" bun run dev
