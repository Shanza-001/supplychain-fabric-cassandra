'use strict';
const { WorkloadModuleBase } = require('@hyperledger/caliper-core');

class QueryWorkload extends WorkloadModuleBase {
  async initializeWorkloadModule(workerIndex, totalWorkers, roundIndex, roundArguments, sutAdapter, sutContext) {
    await super.initializeWorkloadModule(workerIndex, totalWorkers, roundIndex, roundArguments, sutAdapter, sutContext);
    this.fn = roundArguments.fn || 'GetProduct';
    this.ids = [];
    const stamp = Date.now();
    for (let i = 0; i < 20; i++) {
      const id = `Q-${this.workerIndex}-${stamp}-${i}`;
      await this.sutAdapter.sendRequests({
        contractId: 'supplychain',
        contractFunction: 'CreateProduct',
        invokerIdentity: 'User1',
        contractArguments: [id, 'Vaccine Box', 'BATCH-Q', 'Karachi Factory'],
        readOnly: false,
      });
      this.ids.push(id);
    }
  }
  async submitTransaction() {
    const id = this.ids[Math.floor(Math.random() * this.ids.length)];
    await this.sutAdapter.sendRequests({
      contractId: 'supplychain',
      contractFunction: this.fn,
      invokerIdentity: 'User1',
      contractArguments: [id],
      readOnly: true,
    });
  }
}
module.exports.createWorkloadModule = () => new QueryWorkload();
