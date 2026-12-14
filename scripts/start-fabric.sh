#!/bin/bash
docker ps -aq --filter "name=_ccaas" | xargs -r docker rm -f
cd $HOME/supplychain/fabric/fabric-samples/test-network
./network.sh down
./network.sh up createChannel -c supplychannel -ca
cd addOrg3
./addOrg3.sh up -c supplychannel -ca
