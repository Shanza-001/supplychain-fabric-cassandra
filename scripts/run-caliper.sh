#!/bin/bash
set -e
ORG=$HOME/supplychain/fabric/fabric-samples/test-network/organizations/peerOrganizations/org1.example.com
CAL=$HOME/supplychain/caliper
mkdir -p $CAL/identity $HOME/supplychain/benchmarks
cp $ORG/users/User1@org1.example.com/msp/keystore/* $CAL/identity/User1.key
cp $ORG/users/User1@org1.example.com/msp/signcerts/* $CAL/identity/User1.pem
cp $ORG/connection-org1.yaml $CAL/identity/connection-org1.yaml

source $HOME/supplychain/scripts/env.sh
setorg 1 > /dev/null
height() { peer channel getinfo -c supplychannel 2>&1 | grep -o '"height":[0-9]*' | cut -d: -f2; }

H1=$(height); T1=$(date +%s)
echo "Block height before: $H1"

docker run --rm --network host -e NODE_PATH=/caliper/node_modules \
  -v $CAL:/workspace \
  -w /caliper caliper-runner \
  npx caliper launch manager \
    --caliper-workspace /workspace \
    --caliper-networkconfig networks/network.yaml \
    --caliper-benchconfig benchmarks/benchconfig.yaml \
    --caliper-flow-only-test \
    --caliper-fabric-gateway-enabled

H2=$(height); T2=$(date +%s)
BLOCKS=$((H2-H1)); SECS=$((T2-T1))
echo "Block height after: $H2  (blocks created: $BLOCKS in ${SECS}s)"
[ "$BLOCKS" -gt 0 ] && echo "Average block time: $(echo "scale=2; $SECS/$BLOCKS" | bc) s per block" | tee $HOME/supplychain/benchmarks/block-time.txt
cp $CAL/report.html $HOME/supplychain/benchmarks/caliper-report-$(date +%H%M).html
echo "Report saved in ~/supplychain/benchmarks"
