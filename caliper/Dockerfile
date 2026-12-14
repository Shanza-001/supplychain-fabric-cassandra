FROM node:20-slim
WORKDIR /caliper
RUN npm init -y && npm install --only=prod @hyperledger/caliper-cli@0.6.0 \
 && npx caliper bind --caliper-bind-sut fabric:fabric-gateway
