FROM pgvector/pgvector:0.8.7-pg17-trixie

USER root

RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    postgresql-17-pgaudit=17.2-1.pgdg13+1 \
  && rm -rf /var/lib/apt/lists/*
