# PostgreSQL Dockerfile for Evidence Database
FROM postgres:15-alpine

# Install additional extensions if needed
RUN apk add --no-cache \
    postgresql-contrib

# Set environment variables
ENV POSTGRES_DB=evidence_db
ENV POSTGRES_USER=evidence_user
ENV POSTGRES_PASSWORD=evidence_pass

# Copy initialization scripts
COPY init.sql /docker-entrypoint-initdb.d/

# Expose PostgreSQL port
EXPOSE 5432

# Use default PostgreSQL entrypoint
