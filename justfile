port := env_var_or_default("PORT", "5001")

default:
    @just --list

# Start the self-contained development server with repository-local data.
# Port 5000 is commonly occupied by macOS Control Center.
dev mode="":
    if [ "{{mode}}" = "demo" ]; then SEED_DEMO_PASSWORD="demo1234"; export SEED_DEMO_PASSWORD; elif [ -n "{{mode}}" ]; then echo "usage: just dev [demo]" >&2; exit 2; fi; DATA_DIR="{{justfile_directory()}}/data" PORT="{{port}}" bun run dev
