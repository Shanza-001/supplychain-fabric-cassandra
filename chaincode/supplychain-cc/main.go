package main

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/hyperledger/fabric-chaincode-go/shim"
	"github.com/hyperledger/fabric-contract-api-go/contractapi"
)

const (
	MfrMSP  = "Org1MSP" // Manufacturer
	DistMSP = "Org2MSP" // Distributor
	RetMSP  = "Org3MSP" // Retailer

	StatusManufactured    = "MANUFACTURED"
	StatusWithDistributor = "WITH_DISTRIBUTOR"
	StatusWithRetailer    = "WITH_RETAILER"
	StatusSold            = "SOLD"
)

type SmartContract struct {
	contractapi.Contract
}

type Product struct {
	DocType      string `json:"docType"`
	ID           string `json:"id"`
	Name         string `json:"name"`
	BatchNo      string `json:"batchNo"`
	Manufacturer string `json:"manufacturer"`
	Owner        string `json:"owner"`
	OwnerMSP     string `json:"ownerMSP"`
	Status       string `json:"status"`
	Location     string `json:"location"`
	UpdatedAt    string `json:"updatedAt"`
}

type HistoryEntry struct {
	TxID      string   `json:"txId"`
	Timestamp string   `json:"timestamp"`
	IsDelete  bool     `json:"isDelete"`
	Product   *Product `json:"product"`
}

func roleOf(msp string) string {
	switch msp {
	case MfrMSP:
		return "Manufacturer"
	case DistMSP:
		return "Distributor"
	case RetMSP:
		return "Retailer"
	}
	return "Unknown"
}

func callerMSP(ctx contractapi.TransactionContextInterface) (string, error) {
	msp, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return "", fmt.Errorf("cannot read caller identity: %v", err)
	}
	return msp, nil
}

func txTime(ctx contractapi.TransactionContextInterface) (string, error) {
	ts, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return "", err
	}
	return time.Unix(ts.Seconds, int64(ts.Nanos)).UTC().Format(time.RFC3339), nil
}

func readProduct(ctx contractapi.TransactionContextInterface, id string) (*Product, error) {
	data, err := ctx.GetStub().GetState(id)
	if err != nil {
		return nil, fmt.Errorf("failed to read ledger: %v", err)
	}
	if data == nil {
		return nil, fmt.Errorf("product %s does not exist", id)
	}
	var p Product
	if err := json.Unmarshal(data, &p); err != nil {
		return nil, err
	}
	return &p, nil
}

func writeProduct(ctx contractapi.TransactionContextInterface, p *Product) error {
	data, err := json.Marshal(p)
	if err != nil {
		return err
	}
	return ctx.GetStub().PutState(p.ID, data)
}

// CreateProduct: only the Manufacturer (Org1) can register a product.
func (s *SmartContract) CreateProduct(ctx contractapi.TransactionContextInterface, id string, name string, batchNo string, location string) error {
	msp, err := callerMSP(ctx)
	if err != nil {
		return err
	}
	if msp != MfrMSP {
		return fmt.Errorf("only %s (Manufacturer) can create products, caller is %s", MfrMSP, msp)
	}
	exists, err := s.ProductExists(ctx, id)
	if err != nil {
		return err
	}
	if exists {
		return fmt.Errorf("product %s already exists", id)
	}
	now, err := txTime(ctx)
	if err != nil {
		return err
	}
	p := Product{
		DocType:      "product",
		ID:           id,
		Name:         name,
		BatchNo:      batchNo,
		Manufacturer: roleOf(MfrMSP),
		Owner:        roleOf(MfrMSP),
		OwnerMSP:     MfrMSP,
		Status:       StatusManufactured,
		Location:     location,
		UpdatedAt:    now,
	}
	return writeProduct(ctx, &p)
}

// TransferCustody: current holder hands the product to the next party in the chain.
func (s *SmartContract) TransferCustody(ctx contractapi.TransactionContextInterface, id string, newOwnerMSP string, location string) error {
	msp, err := callerMSP(ctx)
	if err != nil {
		return err
	}
	p, err := readProduct(ctx, id)
	if err != nil {
		return err
	}
	if p.Status == StatusSold {
		return fmt.Errorf("product %s is already sold", id)
	}
	if p.OwnerMSP != msp {
		return fmt.Errorf("caller %s is not the current custodian (%s)", msp, p.OwnerMSP)
	}
	switch {
	case msp == MfrMSP && newOwnerMSP == DistMSP:
		p.Status = StatusWithDistributor
	case msp == DistMSP && newOwnerMSP == RetMSP:
		p.Status = StatusWithRetailer
	default:
		return fmt.Errorf("invalid transfer %s -> %s (allowed: Org1MSP->Org2MSP, Org2MSP->Org3MSP)", msp, newOwnerMSP)
	}
	now, err := txTime(ctx)
	if err != nil {
		return err
	}
	p.Owner = roleOf(newOwnerMSP)
	p.OwnerMSP = newOwnerMSP
	p.Location = location
	p.UpdatedAt = now
	return writeProduct(ctx, p)
}

// SellToCustomer: only the Retailer holding the product can sell it.
func (s *SmartContract) SellToCustomer(ctx contractapi.TransactionContextInterface, id string, customerID string, location string) error {
	msp, err := callerMSP(ctx)
	if err != nil {
		return err
	}
	if msp != RetMSP {
		return fmt.Errorf("only %s (Retailer) can sell to customers, caller is %s", RetMSP, msp)
	}
	p, err := readProduct(ctx, id)
	if err != nil {
		return err
	}
	if p.OwnerMSP != RetMSP || p.Status != StatusWithRetailer {
		return fmt.Errorf("product %s is not with the retailer (status: %s)", id, p.Status)
	}
	now, err := txTime(ctx)
	if err != nil {
		return err
	}
	p.Owner = customerID
	p.OwnerMSP = "CUSTOMER"
	p.Status = StatusSold
	p.Location = location
	p.UpdatedAt = now
	return writeProduct(ctx, p)
}

func (s *SmartContract) ProductExists(ctx contractapi.TransactionContextInterface, id string) (bool, error) {
	data, err := ctx.GetStub().GetState(id)
	if err != nil {
		return false, fmt.Errorf("failed to read ledger: %v", err)
	}
	return data != nil, nil
}

func (s *SmartContract) GetProduct(ctx contractapi.TransactionContextInterface, id string) (*Product, error) {
	return readProduct(ctx, id)
}

func (s *SmartContract) GetAllProducts(ctx contractapi.TransactionContextInterface) ([]*Product, error) {
	iter, err := ctx.GetStub().GetStateByRange("", "")
	if err != nil {
		return nil, err
	}
	defer iter.Close()
	list := []*Product{}
	for iter.HasNext() {
		r, err := iter.Next()
		if err != nil {
			return nil, err
		}
		var p Product
		if err := json.Unmarshal(r.Value, &p); err != nil {
			return nil, err
		}
		list = append(list, &p)
	}
	return list, nil
}

// GetProductHistory: full immutable trail of every change to a product.
func (s *SmartContract) GetProductHistory(ctx contractapi.TransactionContextInterface, id string) ([]*HistoryEntry, error) {
	iter, err := ctx.GetStub().GetHistoryForKey(id)
	if err != nil {
		return nil, err
	}
	defer iter.Close()
	history := []*HistoryEntry{}
	for iter.HasNext() {
		r, err := iter.Next()
		if err != nil {
			return nil, err
		}
		entry := &HistoryEntry{
			TxID:      r.TxId,
			Timestamp: time.Unix(r.Timestamp.Seconds, int64(r.Timestamp.Nanos)).UTC().Format(time.RFC3339),
			IsDelete:  r.IsDelete,
		}
		if !r.IsDelete {
			var p Product
			if err := json.Unmarshal(r.Value, &p); err != nil {
				return nil, err
			}
			entry.Product = &p
		}
		history = append(history, entry)
	}
	return history, nil
}

func main() {
	cc, err := contractapi.NewChaincode(&SmartContract{})
	if err != nil {
		log.Panicf("error creating chaincode: %v", err)
	}
	server := &shim.ChaincodeServer{
		CCID:     os.Getenv("CHAINCODE_ID"),
		Address:  os.Getenv("CHAINCODE_SERVER_ADDRESS"),
		CC:       cc,
		TLSProps: shim.TLSProperties{Disabled: true},
	}
	if err := server.Start(); err != nil {
		log.Panicf("error starting chaincode server: %v", err)
	}
}
