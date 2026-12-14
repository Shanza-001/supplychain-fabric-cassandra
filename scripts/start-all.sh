#!/bin/bash
set -e
$HOME/supplychain/scripts/start-fabric.sh
$HOME/supplychain/scripts/deploy-cc.sh
cd $HOME/supplychain/cassandra && docker compose up -d cassandra-dc2
cd $HOME/supplychain/backend && docker compose up -d --build
echo "All started. Backend: http://localhost:3000"
