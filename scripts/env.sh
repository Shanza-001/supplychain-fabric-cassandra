#!/bin/bash
export FABRIC_ROOT=$HOME/supplychain/fabric/fabric-samples/test-network
export PATH=$HOME/supplychain/fabric/fabric-samples/bin:$PATH
export FABRIC_CFG_PATH=$HOME/supplychain/fabric/fabric-samples/config/
export CORE_PEER_TLS_ENABLED=true
ORGS=$FABRIC_ROOT/organizations/peerOrganizations
export ORDERER_CA=$FABRIC_ROOT/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem
ORG1_TLS=$ORGS/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt
ORG2_TLS=$ORGS/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt

setorg() {
  local n=$1
  local port=7051
  [ "$n" = "2" ] && port=9051
  [ "$n" = "3" ] && port=11051
  export CORE_PEER_LOCALMSPID=Org${n}MSP
  export CORE_PEER_TLS_ROOTCERT_FILE=$ORGS/org${n}.example.com/peers/peer0.org${n}.example.com/tls/ca.crt
  export CORE_PEER_MSPCONFIGPATH=$ORGS/org${n}.example.com/users/Admin@org${n}.example.com/msp
  export CORE_PEER_ADDRESS=localhost:$port
  echo "Acting as Org${n}MSP"
}

cc_invoke() {
  peer chaincode invoke -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com \
    --tls --cafile $ORDERER_CA -C supplychannel -n supplychain \
    --peerAddresses localhost:7051 --tlsRootCertFiles $ORG1_TLS \
    --peerAddresses localhost:9051 --tlsRootCertFiles $ORG2_TLS -c "$1"
}

cc_query() {
  peer chaincode query -C supplychannel -n supplychain -c "$1"
}
