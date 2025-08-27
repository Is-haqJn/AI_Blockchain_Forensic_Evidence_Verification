# Anvil Chain A Dockerfile
FROM ghcr.io/foundry-rs/foundry:latest

# Create app directory
WORKDIR /app

# Create entrypoint script
RUN echo '#!/bin/sh\nanvil --host 0.0.0.0 --port 8545 --chain-id 31337 --accounts 10 --balance 1000 --gas-limit 30000000 --gas-price 1000000000 --no-mining' > /app/entrypoint.sh && \
    chmod +x /app/entrypoint.sh

# Expose Anvil port
EXPOSE 8545

# Use custom entrypoint
ENTRYPOINT ["/app/entrypoint.sh"]
