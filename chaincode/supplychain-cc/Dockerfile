FROM golang:1.23-alpine
ARG CC_SERVER_PORT=9999
WORKDIR /app
COPY . .
RUN go mod tidy && CGO_ENABLED=0 go build -o /usr/local/bin/supplychain-cc .
EXPOSE 9999
CMD ["supplychain-cc"]
