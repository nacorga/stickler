// Hook tests block on spawnSync, and vitest chains synchronous tests through
// microtasks only, so a worker never reads its RPC replies while a file runs:
// past 60 s of such tests it fails with `Timeout calling "onTaskUpdate"` though
// every test passed. A macrotask before each test lets the replies in.
import { beforeEach } from "vitest";

beforeEach(() => new Promise((resolve) => setImmediate(resolve)));
