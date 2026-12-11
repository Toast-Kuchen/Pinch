/**
 * Test-CouchDB: CouchDB-kompatibler In-Memory-Server (pouchdb-server / express-pouchdb).
 * NUR für automatische Tests – nicht Teil der Produktion (dort läuft Apache CouchDB).
 */
import { createRequire } from "node:module";
import { createServer } from "node:http";

const require = createRequire(import.meta.url);

export async function startTestCouch({ port = 0 } = {}) {
  const express = require("express");
  const PouchDB = require("pouchdb-core")
    .plugin(require("pouchdb-adapter-memory"))
    .plugin(require("pouchdb-adapter-http"))
    .plugin(require("pouchdb-mapreduce"))
    .plugin(require("pouchdb-replication"));
  const MemPouch = PouchDB.defaults({ adapter: "memory" });
  const expressPouch = require("express-pouchdb")(MemPouch, { mode: "fullCouchDB", inMemoryConfig: true });
  const app = express();
  app.use("/", expressPouch);
  const server = createServer(app);
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  const addr = server.address();
  const url = `http://127.0.0.1:${addr.port}`;
  return {
    url,
    PouchDB,
    async stop() {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    },
  };
}
