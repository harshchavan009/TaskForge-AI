# Add overdraft-protected apply_debit(balance, amount) to ledger.py

- Repository: `https://github.com/example/mini-ledger`
- Starting Commit SHA: `47cf846bd9270b15702cef96b693822c0b42fd58`

## Problem Statement
In repository example/mini-ledger pinned at commit 47cf846bd927, implement the scoped feature targeting ledger.py. Repository currently contains 1 test file(s) and 1 source module(s). Introducing an explicit failure-handling option with deterministic unit tests in ledger.py strengthens benchmark observability. Difficulty: medium; Max modified files: 4; Preserve public API: True.

## Requirements
- **REQ-1**: Implement the core feature logic inside ledger.py with explicit input validation and typed return values. (`ledger.py`)
- **REQ-2**: Preserve existing exported function signatures and HTTP response contracts. (`ledger.py`)
- **REQ-3**: Add automated unit and edge-case tests covering valid inputs, invalid inputs, and boundary conditions.

## Acceptance Criteria
- **AC-1** [unit_test]: New behavior in ledger.py passes all newly authored feature tests with deterministic assertions.
- **AC-2** [integration_test]: All pre-existing repository tests continue to pass without regression in an isolated sandbox.
