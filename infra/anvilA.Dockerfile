# Anvil Chain A Dockerfile
FROM ghcr.io/foundry-rs/foundry:latest

# Create app directory
WORKDIR /app

# Expose Anvil port
EXPOSE 8545

# Default command (can be overridden in docker-compose)
CMD ["anvil", "--host", "0.0.0.0", "--port", "8545", "--chain-id", "31337"]
