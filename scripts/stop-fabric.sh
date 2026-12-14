#!/bin/bash
docker ps -aq --filter "name=_ccaas" | xargs -r docker rm -f
cd $HOME/supplychain/fabric/fabric-samples/test-network
./network.sh down
