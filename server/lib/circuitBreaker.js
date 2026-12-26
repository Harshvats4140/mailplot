class CircuitOpenError extends Error {
  constructor(service) {
    super(`${service} circuit is open.`);
    this.name = 'CircuitOpenError';
    this.code = 'CIRCUIT_OPEN';
    this.service = service;
  }
}

function createCircuitBreaker({ failureThreshold = 5, resetTimeoutMs = 15_000, now = Date.now } = {}) {
  const circuits = new Map();

  async function execute(service, operation) {
    const time = now();
    let circuit = circuits.get(service) || { failures: 0, state: 'closed', openedAt: 0, probeActive: false };
    if (circuit.state === 'open') {
      if (time - circuit.openedAt < resetTimeoutMs) throw new CircuitOpenError(service);
      circuit.state = 'half-open';
      circuit.probeActive = false;
    }
    if (circuit.state === 'half-open' && circuit.probeActive) throw new CircuitOpenError(service);
    if (circuit.state === 'half-open') circuit.probeActive = true;
    circuits.set(service, circuit);

    try {
      const result = await operation();
      circuit.failures = 0;
      circuit.state = 'closed';
      circuit.openedAt = 0;
      circuit.probeActive = false;
      return result;
    } catch (error) {
      circuit.failures += 1;
      circuit.probeActive = false;
      if (circuit.state === 'half-open' || circuit.failures >= failureThreshold) {
        circuit.state = 'open';
        circuit.openedAt = now();
      }
      circuits.set(service, circuit);
      throw error;
    }
  }

  function reset(service) {
    if (service) circuits.delete(service);
    else circuits.clear();
  }

  function status(service) {
    const circuit = circuits.get(service);
    return circuit ? { state: circuit.state, failures: circuit.failures, openedAt: circuit.openedAt } : {
      state: 'closed', failures: 0, openedAt: 0
    };
  }

  return { execute, reset, status };
}

const upstreamCircuits = createCircuitBreaker();

module.exports = { CircuitOpenError, createCircuitBreaker, upstreamCircuits };
