port := env_var_or_default("PORT", "5001")

default:
    @just --list

# Start the self-contained development server with repository-local data.
# Port 5000 is commonly occupied by macOS Control Center.
dev:
    DATA_DIR="{{justfile_directory()}}/data" PORT="{{port}}" bun run dev
