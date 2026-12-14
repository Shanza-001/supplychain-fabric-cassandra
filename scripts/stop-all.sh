#!/bin/bash
cd $HOME/supplychain/backend && docker compose down
cd $HOME/supplychain/iot-simulator && docker compose down
cd $HOME/supplychain/cassandra && docker compose down
$HOME/supplychain/scripts/stop-fabric.sh
