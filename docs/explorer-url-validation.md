# Explorer URL validation

Explorer link construction lives in `src/config/explorer.ts`. Links are built only for validated 64-character transaction hashes, `G...` account ids, and `C...` contract ids. Only HTTPS URLs on allowlisted explorer hosts are accepted, and the network path must match the active Stellar network. Invalid identifiers and untrusted origins return no link.
