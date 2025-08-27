# Anvil Chain B Dockerfile
FROM ghcr.io/foundry-rs/foundry:latest

# Create app directory
WORKDIR /app

# Expose Anvil port
EXPOSE 8546

# Default command (can be overridden in docker-compose)
CMD ["anvil", "--host", "0.0.0.0", "--port", "8546", "--chain-id", "31338"]
