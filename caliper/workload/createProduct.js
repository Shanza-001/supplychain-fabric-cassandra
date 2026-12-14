'use strict';
const { WorkloadModuleBase } = require('@hyperledger/caliper-core');

class CreateProductWorkload extends WorkloadModuleBase {
  constructor() { super(); this.n = 0; this.stamp = Date.now(); }
  async submitTransaction() {
    this.n++;
    const id = `CAL-${this.workerIndex}-${this.stamp}-${this.n}`;
    await this.sutAdapter.sendRequests({
      contractId: 'supplychain',
      contractFunction: 'CreateProduct',
      invokerIdentity: 'User1',
      contractArguments: [id, 'Vaccine Box', 'BATCH-CAL', 'Karachi Factory'],
      readOnly: false,
    });
  }
}
module.exports.createWorkloadModule = () => new CreateProductWorkload();
