# Relayer Service Dockerfile
FROM node:18-alpine

# Set working directory
WORKDIR /app

# Install system dependencies
RUN apk add --no-cache \
    curl \
    git

# Copy package files from root
COPY package*.json ./
COPY tsconfig.json ./
COPY hardhat.config.ts ./

# Install dependencies
RUN npm install --legacy-peer-deps

# Copy source code and contracts
COPY scripts/ ./scripts/
COPY contracts/ ./contracts/

# Create typechain-types directory (will be populated at runtime)
RUN mkdir -p typechain-types

# Create logs directory
RUN mkdir -p logs

# Create non-root user
RUN addgroup -g 1001 -S relayer && \
    adduser -S app -u 1001 -G relayer && \
    chown -R app:relayer /app

# Switch to non-root user
USER app

# Default command
CMD ["npx", "hardhat", "run", "scripts/relayer.ts"]
