#!/bin/bash
cd $HOME/supplychain/fabric/fabric-samples/test-network
./network.sh deployCCAAS -c supplychannel -ccn supplychain -ccp ../../../chaincode/supplychain-cc
