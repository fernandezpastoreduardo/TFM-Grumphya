import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const RESPONSE_BODY_BYTES = 65_536;
const REQUEST_COUNT = 10;
const BYTE_UNIT_MULTIPLIERS = new Map([
  ["B", 1],
  ["kB", 1_000],
  ["MB", 1_000_000],
  ["GB", 1_000_000_000],
]);
const DOCKER_STATS_FORMAT = "{{.NetIO}}";
const SERVER_PROGRAM = `
  const http = require("node:http");
  const body = Buffer.alloc(${RESPONSE_BODY_BYTES}, "x");
  http.createServer((_request, response) => {
    response.writeHead(200, { "content-length": body.length });
    response.end(body);
  }).listen(8080, "0.0.0.0");
`;
const CLIENT_IDLE_PROGRAM = "setInterval(() => {}, 60_000)";
const CLIENT_REQUEST_PROGRAM = `
  const requestCount = ${REQUEST_COUNT};
  const expectedBytes = ${RESPONSE_BODY_BYTES};
  (async () => {
    let receivedBytes = 0;
    for (let requestNumber = 0; requestNumber < requestCount; requestNumber += 1) {
      const response = await fetch("http://synthetic-egress-target:8080/data");
      if (response.status !== 200) throw new Error("Synthetic HTTP status mismatch.");
      receivedBytes += (await response.arrayBuffer()).byteLength;
    }
    if (receivedBytes !== requestCount * expectedBytes) {
      throw new Error("Synthetic response byte total mismatch.");
    }
  })().catch(() => { process.exitCode = 1; });
`;
const image = process.argv[2];

if (!image) {
  throw new Error(
    "Pass a locally built Node API image, for example grumphya-api:<sha>.",
  );
}

const stackId = `egress-stats-poc-${randomUUID()}`;
const networkName = `${stackId}-network`;
const targetName = `${stackId}-target`;
const clientName = `${stackId}-client`;
let networkCreated = false;
const createdContainers = [];

try {
  runDocker(["info", "--format", "{{.ServerVersion}}"]);
  runDocker(["network", "create", networkName]);
  networkCreated = true;
  createContainer({
    name: targetName,
    network: networkName,
    alias: "synthetic-egress-target",
    image,
    program: SERVER_PROGRAM,
  });
  createContainer({
    name: clientName,
    network: networkName,
    image,
    program: CLIENT_IDLE_PROGRAM,
  });

  const before = readNetworkIo(clientName);
  runDocker(["exec", clientName, "node", "-e", CLIENT_REQUEST_PROGRAM]);
  const after = readNetworkIo(clientName);
  const receivedBytes = after.receivedBytes - before.receivedBytes;
  const sentBytes = after.sentBytes - before.sentBytes;
  const expectedResponseBytes = RESPONSE_BODY_BYTES * REQUEST_COUNT;

  if (receivedBytes < expectedResponseBytes || sentBytes <= 0) {
    throw new Error(
      "Docker network counters did not include the synthetic flow.",
    );
  }

  process.stdout.write(
    [
      `container=${clientName}`,
      `syntheticResponseBytes=${expectedResponseBytes}`,
      `receivedBytesDelta=${receivedBytes}`,
      `sentBytesDelta=${sentBytes}`,
    ].join(" ") + "\n",
  );
} finally {
  cleanup();
}

function createContainer({ name, network, alias, image: imageName, program }) {
  const args = ["run", "--detach", "--name", name, "--network", network];
  if (alias) args.push("--network-alias", alias);
  args.push(imageName, "node", "-e", program);
  runDocker(args);
  createdContainers.push(name);
}

function readNetworkIo(containerName) {
  const output = runDocker([
    "stats",
    "--no-stream",
    "--format",
    DOCKER_STATS_FORMAT,
    containerName,
  ]).trim();
  const parsed = parseDockerNetworkIo(output);
  return {
    receivedBytes: parsed.receivedBytes,
    sentBytes: parsed.sentBytes,
  };
}

function parseDockerNetworkIo(value) {
  const match =
    /^(\d+(?:\.\d+)?)\s*(B|kB|MB|GB)\s*\/\s*(\d+(?:\.\d+)?)\s*(B|kB|MB|GB)$/u.exec(
      value,
    );
  if (!match) throw new Error("Docker network counter format is unsupported.");
  const receivedBytes = toBytes(Number(match[1]), match[2]);
  const sentBytes = toBytes(Number(match[3]), match[4]);
  if (!Number.isFinite(receivedBytes) || !Number.isFinite(sentBytes)) {
    throw new Error("Docker returned an invalid network counter.");
  }
  return { receivedBytes, sentBytes };
}

function toBytes(value, unit) {
  const multiplier = BYTE_UNIT_MULTIPLIERS.get(unit);
  if (multiplier === undefined)
    throw new Error("Docker counter unit is invalid.");
  return Math.round(value * multiplier);
}

function cleanup() {
  for (const name of createdContainers.reverse()) {
    runDocker(["rm", "--force", name]);
  }
  if (networkCreated) runDocker(["network", "rm", networkName]);
}

function runDocker(args) {
  try {
    return execFileSync("docker", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error(`Docker POC operation failed: ${args[0]}.`);
  }
}
