# Build the official Caddy release with patched Go, x/net, and go-jose versions.
FROM golang:1.27.4-alpine AS caddy-build
RUN apk add --no-cache git \
  && git clone --depth 1 --branch v2.11.7 https://github.com/caddyserver/caddy.git /src \
  && test "$(git -C /src rev-parse HEAD)" = 72dd0fb067f6d7826c7f79907670ba4a713bfe37
WORKDIR /src/cmd/caddy
RUN go get golang.org/x/net@v0.62.0 github.com/go-jose/go-jose/v4@v4.1.6 github.com/klauspost/compress@v1.20.2 \
  && CGO_ENABLED=0 go build -trimpath -o /caddy .

FROM caddy:2.11.7-alpine
ARG APK_UPGRADE_CACHE_BUST=local
RUN test -n "$APK_UPGRADE_CACHE_BUST" && apk upgrade --no-cache
COPY --from=caddy-build /caddy /usr/bin/caddy
