# Blockchain Supply Chain Traceability with Hyperledger Fabric and Multi-Datacenter Cassandra
SE-315 Cloud Computing, Group 08 ( Shanza Jamali, Waniya Jahanzeb)

Hyperledger Fabric records product custody (Manufacturer, Distributor, Retailer, Customer). Apache Cassandra, in two datacenters, stores IoT sensor readings delivered through Apache Kafka. A Node.js backend and a React dashboard tie them together.

## Folders
chaincode (Go smart contract), cassandra (compose and schema), iot-simulator (Kafka producer and consumer), backend (API and dashboard), caliper (benchmark configs), benchmarks (scripts and results), scripts (start and stop helpers), report.

## Run
1. Download Fabric 2.5.9 into fabric/: `cd fabric && ./install-fabric.sh --fabric-version 2.5.9 docker samples binary`
2. Start everything: `scripts/start-all.sh` (expects the project at ~/supplychain)
3. Open http://localhost:3000
4. Stop: `scripts/stop-all.sh`

Requires Docker with Compose, about 5 GB RAM, Linux.
